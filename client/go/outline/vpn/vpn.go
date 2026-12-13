// Copyright 2024 The Outline Authors
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package vpn

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"sync"
	"sync/atomic"
	"time"

	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/outline/callback"
)

// Config holds the configuration to establish a system-wide [VPNConnection].
type Config struct {
	ID               string `json:"id"`
	InterfaceName    string `json:"interfaceName"`
	IPAddress        string `json:"ipAddress"`
	DNSLinkLocalAddr string `json:"dnsLinkLocalAddress"`
	ConnectionName   string `json:"connectionName"`
	RoutingTableId   uint32 `json:"routingTableId"`
	RoutingPriority  uint32 `json:"routingPriority"`
	ProtectionMark   uint32 `json:"protectionMark"`
}

// platformVPNConn is an interface representing an OS-specific VPN connection.
type platformVPNConn interface {
	// Establish creates a TUN device and routes all system traffic to it.
	Establish(ctx context.Context) error

	// TUN returns a L3 IP tun device associated with the VPN connection.
	TUN() io.ReadWriteCloser

	// Close terminates the VPN connection and closes the TUN device.
	Close() error
}

// closeTimeout is the maximum time out used in platformVPNConn.Close
const closeTimeout = 10 * time.Second

// ConnectionStatus represents the status of a [VPNConnection].
type ConnectionStatus string

const (
	ConnectionConnected     ConnectionStatus = "Connected"
	ConnectionDisconnected  ConnectionStatus = "Disconnected"
	ConnectionConnecting    ConnectionStatus = "Connecting"
	ConnectionDisconnecting ConnectionStatus = "Disconnecting"
)

// VPNConnection represents a system-wide VPN connection.
type VPNConnection struct {
	ID     string           `json:"id"`
	Status ConnectionStatus `json:"status"`

	cancelEst  context.CancelFunc
	wgEst      sync.WaitGroup
	forwarding *Forwarder
	closed     chan struct{}
	closeErr   error

	proxy    *RemoteDevice
	platform platformVPNConn
}

// The global singleton VPN connection.
// This package allows at most one active VPN connection at the same time.
var mu sync.Mutex
var conn *VPNConnection
var stateChangeCb atomic.Int64

// setStatus sets the [VPNConnection] Status and calls the stateChangeCb callback.
func (c *VPNConnection) setStatus(status ConnectionStatus) {
	c.Status = status
	NotifyState(c.ID, status)
}

// NotifyState publishes a desktop connection transition to Electron.
func NotifyState(id string, status ConnectionStatus) {
	if connJson, err := json.Marshal(struct {
		ID     string           `json:"id"`
		Status ConnectionStatus `json:"status"`
	}{id, status}); err == nil {
		callback.DefaultManager().Call(callback.Token(stateChangeCb.Load()), string(connJson))
	} else {
		slog.Warn("failed to marshal VPN connection", "err", err)
	}
}

// SetStateChangeListener sets the given [callback.Token] as a global VPN connection
// state change listener.
// The token should have already been registered with the [callback.DefaultManager].
func SetStateChangeListener(token callback.Token) {
	stateChangeCb.Store(int64(token))
}

// EstablishVPN establishes a new active [VPNConnection] connecting to a [ProxyDevice]
// with the given VPN [Config].
// It first closes any active [VPNConnection] using [CloseVPN], and then marks the
// newly created [VPNConnection] as the currently active connection.
// It returns the new [VPNConnection], or an error if the connection fails.
func EstablishVPN(
	ctx context.Context, conf *Config, sd transport.StreamDialer, pr packetrelay.PacketRelay,
) (_ *VPNConnection, err error) {
	if conf == nil {
		panic("a VPN config must be provided")
	}
	if sd == nil {
		panic("a StreamDialer must be provided")
	}
	if pr == nil {
		panic("a PacketRelay must be provided")
	}

	c := &VPNConnection{ID: conf.ID, Status: ConnectionDisconnected}
	ctx, c.cancelEst = context.WithCancel(ctx)

	if c.platform, err = newPlatformVPNConn(conf); err != nil {
		return
	}

	c.wgEst.Add(1)
	defer c.wgEst.Done()

	if err = atomicReplaceVPNConn(c); err != nil {
		c.platform.Close()
		return
	}

	slog.Debug("establishing vpn connection ...", "id", c.ID)
	c.setStatus(ConnectionConnecting)
	defer func() {
		if err == nil {
			c.setStatus(ConnectionConnected)
		} else {
			c.setStatus(ConnectionDisconnected)
		}
	}()

	if c.proxy, err = ConnectRemoteDevice(ctx, sd, pr); err != nil {
		slog.Error("failed to connect to the remote device", "err", err)
		return
	}
	if err = c.proxy.GetHealthStatus(); err != nil {
		slog.Error("remote device is not healthy", "err", err)
		return
	}
	slog.Info("connected to the remote device")

	if err = c.platform.Establish(ctx); err != nil {
		// No need to call c.platform.Close() cuz it's already tracked in the global conn
		return
	}

	// Pass the packet device directly so io.Copy uses lwIP's WriteTo,
	// which can interrupt a pending packet acknowledgement on Close.
	c.forwarding = StartForwarding(c.platform.TUN(), c.proxy.ReadWriteCloser, c.platform.Close)

	slog.Info("vpn connection established", "id", c.ID)
	return c, nil
}

// CloseVPN terminates the currently active [VPNConnection] and disconnects the proxy.
func CloseVPN() error {
	mu.Lock()
	defer mu.Unlock()
	return closeVPNNoLock()
}

// atomicReplaceVPNConn atomically replaces the global conn with newConn.
func atomicReplaceVPNConn(newConn *VPNConnection) error {
	mu.Lock()
	defer mu.Unlock()
	slog.Debug("replacing the global vpn connection...", "id", newConn.ID)
	if err := closeVPNNoLock(); err != nil {
		return err
	}
	conn = newConn
	slog.Info("global vpn connection replaced", "id", newConn.ID)
	return nil
}

// closeVPNNoLock closes the current VPN connection stored in conn without acquiring
// the mutex. It is assumed that the caller holds the mutex.
func closeVPNNoLock() (err error) {
	if conn == nil {
		return nil
	}

	slog.Debug("terminating the global vpn connection...", "id", conn.ID)
	c := conn
	c.cancelEst()
	c.wgEst.Wait()
	c.setStatus(ConnectionDisconnecting)
	if c.closed == nil {
		c.closed = make(chan struct{})
		go func() {
			defer close(c.closed)
			if c.forwarding != nil {
				c.closeErr = c.forwarding.Close()
				return
			}
			c.closeErr = c.platform.Close()
			if c.proxy != nil {
				c.proxy.Close()
			}
		}()
	}
	select {
	case <-c.closed:
		if c.closeErr != nil {
			// The workers have exited. A later Close can retry platform
			// cleanup without re-closing the shared lwIP device.
			c.forwarding, c.proxy, c.closed = nil, nil, nil
			return c.closeErr
		}
		c.setStatus(ConnectionDisconnected)
		conn = nil
		return nil
	case <-time.After(closeTimeout):
		return fmt.Errorf("timed out closing VPN %q", c.ID)
	}
}

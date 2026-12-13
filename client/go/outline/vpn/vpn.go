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
	"fmt"
	"io"
	"log/slog"
	"time"

	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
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

	notify     func(string, ConnectionStatus)
	forwarding *Forwarder
	closed     chan struct{}
	closeErr   error

	proxy    *RemoteDevice
	platform platformVPNConn
}

// NewConnection allocates the platform resources for one session. The owner
// serializes Establish and Close, including cleanup after a failed Establish.
func NewConnection(conf *Config, notify func(string, ConnectionStatus)) (*VPNConnection, error) {
	platform, err := newPlatformVPNConn(conf)
	if err != nil {
		return nil, err
	}
	return &VPNConnection{ID: conf.ID, Status: ConnectionDisconnected, platform: platform, notify: notify}, nil
}

func (c *VPNConnection) setStatus(status ConnectionStatus) {
	c.Status = status
	c.notify(c.ID, status)
}

// Establish activates this connection and starts forwarding packets.
func (c *VPNConnection) Establish(ctx context.Context, sd transport.StreamDialer, pr packetrelay.PacketRelay) (err error) {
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
		return
	}

	// Pass the packet device directly so io.Copy uses lwIP's WriteTo,
	// which can interrupt a pending packet acknowledgement on Close.
	c.forwarding = StartForwarding(c.platform.TUN(), c.proxy.ReadWriteCloser, c.platform.Close)

	slog.Info("vpn connection established", "id", c.ID)
	return nil
}

// Close shuts down this connection's workers and releases its resources.
// A timed-out or failed cleanup can be retried on the same handle.
func (c *VPNConnection) Close() error {
	if c.platform == nil {
		return nil
	}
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
		c.platform = nil
		return nil
	case <-time.After(closeTimeout):
		return fmt.Errorf("timed out closing VPN %q", c.ID)
	}
}

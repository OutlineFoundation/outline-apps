// Copyright 2026 The Outline Authors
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

package outline

import (
	"context"
	"errors"
	"log/slog"
	"strconv"
	"sync"
	"time"

	"github.com/Microsoft/go-winio"

	"localhost/client/go/outline/configregistry"
	"localhost/client/go/outline/connectivity"
	"localhost/client/go/outline/platerrors"
	"localhost/client/go/outline/vpn"
)

// One routing session can span several forwarding clients (uplink changes).
// Only its run goroutine owns the pipe, forwarding devices and retries.
type windowsSession struct {
	notify     func(string, vpn.ConnectionStatus)
	req        establishVpnRequestJSON
	cancel     context.CancelFunc
	power      chan bool
	ready      chan struct{}
	done       chan struct{}
	runErr     error
	cleanupErr error
	state      vpn.ConnectionStatus
}

type vpnAPI struct {
	vpnStateListener
	mu      sync.Mutex
	session *windowsSession
}

// Establish stops any previous session and waits for the new session's initial
// forwarding setup. A manual start needs a working uplink. An automatic restore
// can return while the session is still waiting for a gateway or retrying setup.
func (api *vpnAPI) Establish(input string) error {
	req, err := parseEstablishRequest(input)
	if err != nil {
		return err
	}
	api.mu.Lock()
	if err = api.stopLocked(); err != nil {
		api.mu.Unlock()
		return err
	}
	ctx, cancel := context.WithCancel(context.Background())
	s := &windowsSession{notify: api.notify, req: req, cancel: cancel, power: make(chan bool, 1), ready: make(chan struct{}), done: make(chan struct{})}
	api.session = s
	go func() {
		defer close(s.done)
		defer cancel()
		s.status(vpn.ConnectionConnecting)
		s.runErr = s.run(ctx)
		s.status(vpn.ConnectionDisconnected)
		if s.runErr != nil && !errors.Is(s.runErr, context.Canceled) {
			slog.Warn("Windows VPN ended", "err", s.runErr)
		}
	}()
	api.mu.Unlock()
	select {
	case <-s.ready:
		return nil
	case <-s.done:
		return s.runErr
	}
}

// Close cancels the active session and waits for forwarding and routing cleanup.
// Closing an idle controller succeeds.
func (api *vpnAPI) Close() error {
	api.mu.Lock()
	defer api.mu.Unlock()
	return api.stopLocked()
}

// stopLocked keeps the session handle on timeout or reset failure so a later
// Close or Establish can finish cleanup. The caller holds api.mu.
func (api *vpnAPI) stopLocked() error {
	s := api.session
	if s == nil {
		return nil
	}
	s.cancel()
	select {
	case <-s.done:
	case <-time.After(45 * time.Second):
		return platerrors.PlatformError{Code: platerrors.DisconnectSystemVPNFailed, Message: "timed out waiting for Windows VPN to stop"}
	}
	if s.cleanupErr != nil {
		if err := resetAfterPipeLoss(); err != nil {
			return err
		}
	}
	api.session = nil
	return nil
}

// SetSuspended posts the latest desired power state to the active session.
// The forwarding loop applies it asynchronously. An idle controller ignores it.
func (api *vpnAPI) SetSuspended(suspended bool) {
	api.mu.Lock()
	defer api.mu.Unlock()
	if s := api.session; s != nil {
		select {
		case <-s.power:
		default:
		}
		s.power <- suspended
	}
}

// status notifies Electron once per transition, including reconnects on the same ID.
func (s *windowsSession) status(state vpn.ConnectionStatus) {
	if state != s.state {
		s.state = state
		s.notify(s.req.VPN.ID, state)
	}
}

func dialRouting(ctx context.Context) (*routingPipe, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	c, err := winio.DialPipeContext(ctx, `\\.\pipe\OutlineServicePipe`)
	if err != nil {
		return nil, platerrors.PlatformError{Code: "ERR_ROUTING_SERVICE_NOT_RUNNING", Message: "could not open OutlineService pipe", Cause: platerrors.ToPlatformError(err)}
	}
	return openRoutingPipe(c), nil
}

// resetAfterPipeLoss opens a fresh pipe to remove routes left by a broken session.
func resetAfterPipeLoss() error {
	p, err := dialRouting(context.Background())
	if err != nil {
		return err
	}
	defer p.close()
	return p.reset()
}

// run checks connectivity for manual starts, configures routing through
// OutlineService, and requests a routing reset when the session exits.
func (s *windowsSession) run(ctx context.Context) error {
	if !s.req.IsAutoConnect {
		c, err := new(ClientConfig).new(s.req.VPN.ID, s.req.Client)
		if err != nil {
			return err
		}
		if err = connectivity.CheckTCPConnectivity(c); err != nil {
			return err
		}
	}
	p, err := dialRouting(ctx)
	if err != nil {
		return err
	}
	defer func() {
		s.cleanupErr = p.reset()
		p.close()
		if s.cleanupErr != nil {
			s.cleanupErr = resetAfterPipeLoss()
		}
		if s.cleanupErr != nil {
			slog.Warn("reset Windows routing", "err", s.cleanupErr)
		}
	}()
	// Existing services require proxyIp as a key. Route selection scans the
	// default routes independently of its value.
	if err = p.request("configureRouting", map[string]string{"proxyIp": "", "isAutoConnect": strconv.FormatBool(s.req.IsAutoConnect)}); err != nil {
		return err
	}
	r, err := p.await("configureRouting")
	if err != nil {
		return err
	}
	return s.forwardOnUplink(ctx, r, p.replies)
}

// forwardOnUplink keeps the routing session open across gateway and power
// changes. It stops and joins the old packet workers before starting a new
// forwarder, waiting for an uplink and a resumed machine as needed.
func (s *windowsSession) forwardOnUplink(ctx context.Context, initial routingReply, replies <-chan routingReply) error {
	var forwarding *vpn.Forwarder
	var ended <-chan struct{}
	var client *Client
	stop := func() {
		if forwarding != nil {
			forwarding.Close()
			client.EndSession()
			forwarding = nil
			ended = nil
		}
	}
	defer stop()
	index, _ := strconv.Atoi(initial.GatewayAdapterIndex)
	suspended := false
	start := func() error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if index <= 0 || suspended {
			return nil
		}
		var err error
		forwarding, client, err = s.startForwarding(index)
		if err == nil {
			ended = forwarding.Done()
			s.status(vpn.ConnectionConnected)
		}
		return err
	}
	var retry <-chan time.Time
	if index > 0 && !suspended {
		if err := start(); err != nil {
			if !s.req.IsAutoConnect {
				return err
			}
			slog.Warn("restore Windows forwarding", "err", err)
			retry = time.After(2 * time.Second)
		}
	} else if !s.req.IsAutoConnect {
		return errors.New("OutlineService returned no gateway")
	}
	close(s.ready)
	for {
		select {
		case <-ctx.Done():
			s.status(vpn.ConnectionDisconnecting)
			return ctx.Err()
		case r, ok := <-replies:
			if !ok {
				return errors.New("OutlineService disconnected")
			}
			if r.Action != "statusChanged" {
				continue
			}
			index = 0
			if r.ConnectionStatus == 0 {
				index, _ = strconv.Atoi(r.GatewayAdapterIndex)
			}
		case suspended = <-s.power:
		case <-ended:
			stop()
			s.status(vpn.ConnectionConnecting)
			retry = time.After(2 * time.Second)
			continue
		case <-retry:
		}
		stop()
		retry = nil
		s.status(vpn.ConnectionConnecting)
		if err := start(); err != nil {
			slog.Warn("restart Windows forwarding", "err", err)
			retry = time.After(2 * time.Second)
		}
	}
}

// startForwarding binds a new client to the selected uplink and starts copying
// packets between TAP and the proxy. The caller closes the forwarder and ends
// the client session before replacing them.
func (s *windowsSession) startForwarding(index int) (*vpn.Forwarder, *Client, error) {
	cfg := ClientConfig{TransportParser: configregistry.NewDefaultTransportProvider(newTCPDialerWithAdapter(index), newUDPDialerWithAdapter(index), newUDPListenerWithAdapter(index))}
	client, err := s.req.startClient(&cfg)
	if err != nil {
		return nil, nil, err
	}
	local, err := vpn.OpenWindowsTAP()
	if err != nil {
		client.EndSession()
		return nil, nil, platerrors.PlatformError{Code: platerrors.SetupSystemVPNFailed, Message: "open Outline TAP", Cause: platerrors.ToPlatformError(err)}
	}
	remote, err := vpn.OpenRemoteDevice(client, client)
	if err != nil {
		local.Close()
		client.EndSession()
		return nil, nil, err
	}
	return vpn.StartForwarding(local, remote, local.Close), client, nil
}

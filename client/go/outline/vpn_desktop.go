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

//go:build linux || windows

package outline

import (
	"encoding/json"
	"log/slog"
	"net"
	"strconv"
	"sync/atomic"
	"syscall"

	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/outline/callback"
	"localhost/client/go/outline/configregistry"
	perrs "localhost/client/go/outline/platerrors"
	"localhost/client/go/outline/vpn"
)

// establishVpnRequestJSON is sent by Electron main on both desktop platforms.
type establishVpnRequestJSON struct {
	IsAutoConnect bool       `json:"isAutoConnect"`
	Client        string     `json:"client"`
	VPN           vpn.Config `json:"vpn"`
}

func parseEstablishRequest(input string, defaults vpn.Config) (establishVpnRequestJSON, error) {
	req := establishVpnRequestJSON{VPN: defaults}
	if err := json.Unmarshal([]byte(input), &req); err != nil {
		return req, perrs.PlatformError{Code: perrs.InvalidConfig, Message: "invalid VPN config format", Cause: perrs.ToPlatformError(err)}
	}
	req.VPN.IPAddress = req.VPN.IPAddress.Unmap()
	req.VPN.DNSLinkLocalAddr = req.VPN.DNSLinkLocalAddr.Unmap()
	if req.VPN.InterfaceName == "" || !req.VPN.IPAddress.Is4() || !req.VPN.DNSLinkLocalAddr.Is4() {
		return req, perrs.PlatformError{Code: perrs.InvalidConfig, Message: "VPN requires an interface name, a local IPv4 address and a DNS IPv4 address"}
	}
	return req, nil
}

// startClient builds the desktop dialers and starts the transport session.
// control protects each outbound socket from capture by the VPN.
// The caller owns the returned client and must call EndSession.
func (req *establishVpnRequestJSON) startClient(control func(string, string, syscall.RawConn) error) (*Client, error) {
	parse := configregistry.NewDesktopTransportParser(
		req.VPN.DNSLinkLocalAddr,
		&transport.TCPDialer{Dialer: net.Dialer{KeepAlive: -1, Control: control}},
		&transport.UDPDialer{Dialer: net.Dialer{Control: control}},
		&transport.UDPListener{ListenConfig: net.ListenConfig{Control: control}},
	)
	client, err := new(ClientConfig).newWithTransport(req.VPN.ID, req.Client, parse)
	if err != nil {
		return nil, err
	}
	if err := client.StartSession(); err != nil {
		return nil, perrs.PlatformError{Code: perrs.SetupTrafficHandlerFailed, Message: "start backend client", Cause: perrs.ToPlatformError(err)}
	}
	return client, nil
}

type vpnStateListener struct {
	callbacks *callback.Manager
	token     atomic.Int64
}

func newVPNAPI(callbacks *callback.Manager) *vpnAPI {
	return &vpnAPI{vpnStateListener: vpnStateListener{callbacks: callbacks}}
}

// setStateChangeListener selects the registered callback for this controller
// across connection replacements.
func (l *vpnStateListener) setStateChangeListener(cbTokenStr string) error {
	cbToken, err := strconv.Atoi(cbTokenStr)
	if err != nil {
		return perrs.PlatformError{
			Code:    perrs.InternalError,
			Message: "invalid callback token",
			Cause:   perrs.ToPlatformError(err),
		}
	}
	l.token.Store(int64(cbToken))
	return nil
}

// notify delivers a session's ID and status to the currently selected callback.
func (l *vpnStateListener) notify(id string, status vpn.ConnectionStatus) {
	token := callback.Token(l.token.Load())
	if token == 0 {
		return
	}
	event, err := json.Marshal(struct {
		ID     string               `json:"id"`
		Status vpn.ConnectionStatus `json:"status"`
	}{id, status})
	if err != nil {
		slog.Warn("failed to marshal VPN connection", "err", err)
		return
	}
	l.callbacks.Call(token, string(event))
}

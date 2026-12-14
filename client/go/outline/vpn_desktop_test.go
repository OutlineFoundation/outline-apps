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

//go:build linux || windows

package outline

import (
	"net/netip"
	"strconv"
	"testing"

	"github.com/stretchr/testify/require"
	"localhost/client/go/outline/callback"
	"localhost/client/go/outline/vpn"
)

type stateRecorder struct{ events []string }

func (r *stateRecorder) OnCall(event string) string {
	r.events = append(r.events, event)
	return ""
}

func TestVPNListenersBelongToTheirControllers(t *testing.T) {
	registry := callback.NewManager()
	first, second := newVPNAPI(registry), newVPNAPI(registry)
	a, b := new(stateRecorder), new(stateRecorder)
	require.NoError(t, first.setStateChangeListener(strconv.Itoa(int(registry.Register(a)))))
	require.NoError(t, second.setStateChangeListener(strconv.Itoa(int(registry.Register(b)))))
	first.notify("a", vpn.ConnectionConnected)
	second.notify("b", vpn.ConnectionDisconnected)
	require.Equal(t, []string{`{"id":"a","status":"Connected"}`}, a.events)
	require.Equal(t, []string{`{"id":"b","status":"Disconnected"}`}, b.events)
}

func TestEstablishRequestTunnelSettings(t *testing.T) {
	installed := vpn.Config{
		InterfaceName:    "outline-tap0",
		IPAddress:        netip.MustParseAddr("10.0.85.2"),
		DNSLinkLocalAddr: netip.MustParseAddr("169.254.113.53"),
	}
	req, err := parseEstablishRequest(`{"vpn":{"id":"saved"}}`, installed)
	require.NoError(t, err)
	want := installed
	want.ID = "saved"
	require.Equal(t, want, req.VPN)

	req, err = parseEstablishRequest(`{"vpn":{"interfaceName":"test-tun","ipAddress":"10.0.86.5","dnsLinkLocalAddress":"169.254.42.53"}}`, installed)
	require.NoError(t, err)
	require.Equal(t, "test-tun", req.VPN.InterfaceName)
	require.Equal(t, "10.0.86.5", req.VPN.IPAddress.String())
	require.Equal(t, "169.254.42.53", req.VPN.DNSLinkLocalAddr.String())
	_, err = parseEstablishRequest(`{"vpn":{"dnsLinkLocalAddress":"::1"}}`, installed)
	require.Error(t, err)
}

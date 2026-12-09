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

package windns

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/transport"
)

func TestDirectDialers(t *testing.T) {
	const name = "proxy.example:8443"
	for _, network := range []string{"tcp", "udp"} {
		t.Run(network, func(t *testing.T) {
			var mu sync.Mutex
			var lookedUp, dialed []string
			unavailable := errors.New("unavailable")
			lookup := func(ctx context.Context, host string) ([]netip.Addr, error) {
				mu.Lock()
				defer mu.Unlock()
				lookedUp = append(lookedUp, host)
				if host != "proxy.example" {
					return nil, unavailable
				}
				return []netip.Addr{netip.MustParseAddr("192.0.2.1"), netip.MustParseAddr("192.0.2.2")}, nil
			}
			recordDial := func(_ context.Context, address string) error {
				mu.Lock()
				defer mu.Unlock()
				dialed = append(dialed, address)
				if address == "192.0.2.1:8443" {
					return unavailable
				}
				return nil
			}
			tcp, udp := WithDNS(transport.FuncStreamDialer(func(ctx context.Context, address string) (transport.StreamConn, error) {
				if err := recordDial(ctx, address); err != nil {
					return nil, err
				}
				return &net.TCPConn{}, nil
			}), transport.FuncPacketDialer(func(ctx context.Context, address string) (net.Conn, error) {
				if err := recordDial(ctx, address); err != nil {
					return nil, err
				}
				return &net.UDPConn{}, nil
			}), lookup)
			dial := func(address string) error {
				if network == "tcp" {
					_, err := tcp.DialStream(t.Context(), address)
					return err
				}
				_, err := udp.DialPacket(t.Context(), address)
				return err
			}
			require.NoError(t, dial("192.0.2.3:53"))
			require.NoError(t, dial(name))
			require.ErrorIs(t, dial("unavailable.example:443"), unavailable)
			mu.Lock()
			defer mu.Unlock()
			require.Equal(t, []string{"proxy.example", "unavailable.example"}, lookedUp)
			require.Equal(t, []string{"192.0.2.3:53", "192.0.2.1:8443", "192.0.2.2:8443"}, dialed)
		})
	}
}

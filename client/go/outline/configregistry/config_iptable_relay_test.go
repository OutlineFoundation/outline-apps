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

package configregistry

import (
	"bytes"
	"context"
	"errors"
	"net"
	"net/netip"
	"runtime"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/network/dnstruncate"
	"golang.getoutline.org/sdk/network/packetrelay"
	"localhost/client/go/configyaml"
	"localhost/client/go/outline/connectivity"
)

func parseUDPConfig(t *testing.T, input string) (*TransportPair, error) {
	t.Helper()
	node, err := configyaml.ParseConfigYAML(input)
	require.NoError(t, err)
	return newTestTransportProvider().Parse(t.Context(), node)
}

func TestIPTableUDPFirstSupported(t *testing.T) {
	input := `
$type: tcpudp
tcp: {$type: block}
udp:
  $type: first-supported
  options:
    - $type: iptable
      table:
        - ips: [192.0.2.1]
          listener: {$type: direct}
      fallback: {$type: shadowsocks, endpoint: example.com:443, cipher: chacha20-ietf-poly1305, secret: example}
    - {$type: block}
`
	pair, err := parseUDPConfig(t, input)
	require.NoError(t, err)
	if runtime.GOOS == "windows" {
		require.Equal(t, ConnTypeBlocked, pair.PacketRelay.ConnType)
		_, err := parseUDPConfig(t, `{$type: tcpudp, tcp: {$type: block}, udp: {$type: iptable, table: [{ips: [192.0.2.1], listener: {$type: direct}}]}}`)
		require.ErrorIs(t, err, errors.ErrUnsupported)
	} else {
		require.Equal(t, ConnTypePartial, pair.PacketRelay.ConnType)
		require.Empty(t, pair.PacketRelay.FirstHop)
	}
}

func TestIPTableUDPEmptyIPList(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("UDP iptable is unsupported on Windows")
	}
	pair, err := parseUDPConfig(t, `
$type: tcpudp
tcp: {$type: block}
udp:
  $type: iptable
  table:
    - ips: []
      listener: {$type: direct}
  fallback: {$type: block}
`)
	require.NoError(t, err)
	require.Equal(t, ConnTypeBlocked, pair.PacketRelay.ConnType)
}

func TestIPTableUDPConfigErrors(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("UDP iptable is unsupported on Windows")
	}
	for _, tc := range []struct{ config, message string }{
		{`{table: []}`, "at least one table entry"},
		{`{table: [{ips: [192.0.2.1]}]}`, "no listener specified"},
		{`{table: [{ips: [invalid], listener: {$type: direct}}]}`, "not a valid IP address"},
		{`{table: [{ips: [192.0.2.1], listener: {$type: missing}}]}`, "iptable entry 0"},
		{`{table: [{ips: [192.0.2.1], listener: {$type: block}}], fallback: {$type: missing}}`, "iptable fallback"},
	} {
		node, err := configyaml.ParseConfigYAML(tc.config)
		require.NoError(t, err)
		cfg := node.(map[string]any)
		cfg["$type"] = "iptable"
		_, err = newTestTransportProvider().Parse(t.Context(), map[string]any{"$type": "tcpudp", "tcp": map[string]any{"$type": "block"}, "udp": cfg})
		require.ErrorContains(t, err, tc.message)
	}
}

func TestIPTableUDPReceivesFromAnotherPeer(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("UDP iptable is unsupported on Windows")
	}
	pair, err := parseUDPConfig(t, `
$type: tcpudp
tcp: {$type: block}
udp:
  $type: iptable
  table:
    - ips: [127.0.0.0/8]
      listener:
        $type: iptable
        table: [{ips: [127.0.0.1], listener: {$type: direct}}]
  fallback: {$type: block}
`)
	require.NoError(t, err)
	require.Equal(t, ConnTypeDirect, pair.PacketRelay.ConnType)
	local := &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)}
	first, err := net.ListenUDP("udp4", local)
	require.NoError(t, err)
	defer first.Close()
	other, err := net.ListenUDP("udp4", local)
	require.NoError(t, err)
	defer other.Close()
	require.NoError(t, first.SetDeadline(time.Now().Add(3*time.Second)))
	s, rx, err := pair.PacketRelay.NewAssociation()
	require.NoError(t, err)
	defer s.Close()
	require.ErrorContains(t, s.SendPacket(nil, netip.MustParseAddrPort("192.0.2.1:53")), "blocked by config")
	require.NoError(t, s.SendPacket([]byte("first"), first.LocalAddr().(*net.UDPAddr).AddrPort()))
	var small [16]byte
	n, client, err := first.ReadFromUDP(small[:])
	require.NoError(t, err)
	require.Equal(t, "first", string(small[:n]))

	// The reply comes from a different port and exceeds the SDK listener
	// adapter's 2 KiB read buffer. The app receives the whole datagram.
	want := bytes.Repeat([]byte("abcd"), 1250)
	_, err = other.WriteToUDP(want, client)
	require.NoError(t, err)
	type received struct {
		p    []byte
		addr netip.AddrPort
	}
	replies := make(chan received, 1)
	go rx.ReceivePackets(packetHandlerFunc(func(p []byte, src netip.AddrPort) error {
		replies <- received{bytes.Clone(p), netip.AddrPortFrom(src.Addr().Unmap(), src.Port())}
		return nil
	}))
	select {
	case got := <-replies:
		require.Equal(t, want, got.p)
		require.Equal(t, other.LocalAddr().String(), got.addr.String())
	case <-time.After(3 * time.Second):
		t.Fatal("missing reply from second peer")
	}
}

type testListenerFunc func(context.Context) (net.PacketConn, error)

func (f testListenerFunc) ListenPacket(ctx context.Context) (net.PacketConn, error) { return f(ctx) }

type idleTestSocket struct {
	net.PacketConn // Only ReadFrom, WriteTo and Close are used by a routed leaf.
	done           chan struct{}
	once           sync.Once
}

func (s *idleTestSocket) ReadFrom([]byte) (int, net.Addr, error) {
	<-s.done
	return 0, nil, net.ErrClosed
}
func (s *idleTestSocket) WriteTo(p []byte, _ net.Addr) (int, error) { return len(p), nil }
func (s *idleTestSocket) Close() error                              { s.once.Do(func() { close(s.done) }); return nil }

func TestIPTableUDPAssociationLifetime(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("UDP iptable is unsupported on Windows")
	}
	synctest.Test(t, func(t *testing.T) {
		active, quiet := make(chan *idleTestSocket, 4), make(chan *idleTestSocket, 4)
		started, canceled := make(chan struct{}), make(chan struct{})
		var slowOnce sync.Once
		parse := NewIPTablePacketRelaySubParser(func(_ context.Context, node configyaml.ConfigNode) (*PacketRelay, error) {
			pl := testListenerFunc(func(ctx context.Context) (net.PacketConn, error) {
				s := &idleTestSocket{done: make(chan struct{})}
				switch node {
				case "quiet":
					quiet <- s
				case "active":
					active <- s
				case "slow":
					slowOnce.Do(func() { close(started) })
					<-ctx.Done()
					close(canceled)
					return nil, ctx.Err()
				}
				return s, nil
			})
			return newListenerRelay(pl, ConnectionProviderInfo{ConnType: ConnTypeDirect})
		})
		node, err := configyaml.ParseConfigYAML(`{table: [{ips: [192.0.2.1], listener: quiet}, {ips: [192.0.2.2], listener: slow}], fallback: active}`)
		require.NoError(t, err)
		r, err := parse(t.Context(), node.(map[string]any))
		require.NoError(t, err)
		s, rx, err := r.NewAssociation()
		require.NoError(t, err)
		stopped := make(chan error, 1)
		go func() {
			stopped <- rx.ReceivePackets(packetHandlerFunc(func([]byte, netip.AddrPort) error { return nil }))
		}()
		q, a := netip.MustParseAddrPort("192.0.2.1:53"), netip.MustParseAddrPort("203.0.113.1:53")
		require.NoError(t, s.SendPacket(nil, q))
		qSocket := <-quiet
		for range 2 {
			time.Sleep(20 * time.Second)
			require.NoError(t, s.SendPacket(nil, a))
		}
		aSocket := <-active
		require.NoError(t, s.SendPacket(nil, q))
		require.Empty(t, quiet, "sending on a different route keeps the quiet route's mapping")
		require.Empty(t, active)
		pending := make(chan error, 1)
		go func() { pending <- s.SendPacket(nil, netip.MustParseAddrPort("192.0.2.2:53")) }()
		<-started
		time.Sleep(udpIdleTimeout + time.Second)
		require.ErrorIs(t, <-pending, packetrelay.ErrClosed)
		<-canceled
		<-qSocket.done
		<-aSocket.done
		require.ErrorIs(t, <-stopped, packetrelay.ErrClosed)
	})
}

func TestIPTableUDPProbesNativeChild(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("UDP iptable is unsupported on Windows")
	}
	synctest.Test(t, func(t *testing.T) {
		responder, err := dnstruncate.NewPacketRelay()
		require.NoError(t, err)
		dests := make(chan netip.AddrPort, 1)
		notifications := 0
		native := &PacketRelay{
			PacketRelay:          recordRelay{responder, dests},
			NotifyNetworkChanged: func() { notifications++ },
		}
		parse := NewIPTablePacketRelaySubParser(func(context.Context, configyaml.ConfigNode) (*PacketRelay, error) { return native, nil })
		node, err := configyaml.ParseConfigYAML(`{table: [{ips: [1.1.1.1], listener: native}], fallback: native}`)
		require.NoError(t, err)
		router, err := parse(t.Context(), node.(map[string]any))
		require.NoError(t, err)
		router.NotifyNetworkChanged()
		require.Equal(t, 1, notifications)
		require.NoError(t, connectivity.CheckUDPRelayConnectivity(router))
		require.Equal(t, netip.MustParseAddrPort("1.1.1.1:53"), <-dests)
	})
}

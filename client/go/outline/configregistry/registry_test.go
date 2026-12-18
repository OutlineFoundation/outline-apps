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

package configregistry

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"testing"
	"testing/synctest"

	"golang.getoutline.org/sdk/network/dnstruncate"
	"golang.getoutline.org/sdk/network/packetrelay"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/configyaml"
)

func newTestTransportProvider() *configyaml.TypeParser[*TransportPair] {
	tcpDialer := &transport.TCPDialer{Dialer: net.Dialer{KeepAlive: -1}}
	udpDialer := &transport.UDPDialer{}
	return NewDefaultTransportProvider(tcpDialer, udpDialer, &transport.UDPListener{})
}

func TestRegisterDefaultProviders(t *testing.T) {
	provider := newTestTransportProvider()

	node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp: &shared
  $type: shadowsocks
  endpoint: example.com:1234
  cipher: chacha20-ietf-poly1305
  secret: SECRET
udp: *shared`)
	require.NoError(t, err)

	d, err := provider.Parse(context.Background(), node)
	require.NoError(t, err)

	require.NotNil(t, d.StreamDialer)
	require.NotNil(t, d.PacketRelay)
	require.Equal(t, "example.com:1234", d.StreamDialer.FirstHop)
	require.Equal(t, ConnTypeTunneled, d.StreamDialer.ConnType)
	require.Equal(t, "example.com:1234", d.PacketRelay.FirstHop)
	require.Equal(t, ConnTypeTunneled, d.PacketRelay.ConnType)
}

func TestRegisterParseURL(t *testing.T) {
	provider := newTestTransportProvider()

	node, err := configyaml.ParseConfigYAML(`ss://Y2hhY2hhMjAtaWV0Zi1wb2x5MTMwNTpaTXJSMW92ZmRBaEQ@example.com:4321/#My%20Server`)
	require.NoError(t, err)

	d, err := provider.Parse(context.Background(), node)
	require.NoError(t, err)

	require.NotNil(t, d.StreamDialer)
	require.NotNil(t, d.PacketRelay)
	require.Equal(t, "example.com:4321", d.StreamDialer.FirstHop)
	require.Equal(t, ConnTypeTunneled, d.StreamDialer.ConnType)
	require.Equal(t, "example.com:4321", d.PacketRelay.FirstHop)
	require.Equal(t, ConnTypeTunneled, d.PacketRelay.ConnType)
}

func TestRegisterParseURLInQuotes(t *testing.T) {
	provider := newTestTransportProvider()

	node, err := configyaml.ParseConfigYAML(`"ss://Y2hhY2hhMjAtaWV0Zi1wb2x5MTMwNTpaTXJSMW92ZmRBaEQ@example.com:4321/#My%20Server"`)
	require.NoError(t, err)

	d, err := provider.Parse(context.Background(), node)
	require.NoError(t, err)

	require.NotNil(t, d.StreamDialer)
	require.NotNil(t, d.PacketRelay)
	require.Equal(t, "example.com:4321", d.StreamDialer.FirstHop)
	require.Equal(t, ConnTypeTunneled, d.StreamDialer.ConnType)
	require.Equal(t, "example.com:4321", d.PacketRelay.FirstHop)
	require.Equal(t, ConnTypeTunneled, d.PacketRelay.ConnType)
}

type errorStreamDialer struct {
	name string
}

func (d *errorStreamDialer) DialStream(ctx context.Context, addr string) (transport.StreamConn, error) {
	return nil, fmt.Errorf("dialer '%s' called for address '%s'", d.name, addr)
}

func TestParseIPTableTCP(t *testing.T) {
	tp := NewDefaultTransportProvider(
		&errorStreamDialer{name: "default-tcp"},
		nil, // UDP transport not under test.
		&transport.UDPListener{},
	)

	yamlConfig := `$type: tcpudp
tcp:
  $type: iptable
  table:
    - ips:
        - 192.168.1.128
      dialer: &shared
        $type: shadowsocks
        endpoint: example.com:1234
        cipher: chacha20-ietf-poly1305
        secret: SECRET
    - ips:
        - 2001:db8:1:1::/64
      dialer: *shared
udp: null`

	node, err := configyaml.ParseConfigYAML(yamlConfig)
	require.NoError(t, err)

	transportPair, err := tp.Parse(context.Background(), node)
	require.NoError(t, err)
	require.NotNil(t, transportPair.StreamDialer, "StreamDialer should be configured")

	_, err = transportPair.DialStream(context.Background(), "192.168.1.128:12345")
	require.Error(t, err)
	require.Contains(t, err.Error(), "dialer 'default-tcp' called for address 'example.com:1234'", "Traffic to proxy IP should use the default mock dialer via shadowsocks config")

	_, err = transportPair.DialStream(context.Background(), "[2001:db8:1:1::a:b]:443")
	require.Error(t, err)
	require.Contains(t, err.Error(), "dialer 'default-tcp' called for address 'example.com:1234'", "Traffic to proxy IPv6 should use the default mock dialer")

	_, err = transportPair.DialStream(context.Background(), "8.8.8.8:53")
	require.Error(t, err)
	require.Contains(t, err.Error(), "no dialer available for address 8.8.8.8:53")
}

func TestParseDefaultAndBlockTCP(t *testing.T) {
	provider := newTestTransportProvider()
	ctx := context.Background()

	t.Run("direct", func(t *testing.T) {
		node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp:
  $type: direct
udp: null`)
		require.NoError(t, err)

		transportPair, err := provider.Parse(ctx, node)
		require.NoError(t, err)
		require.NotNil(t, transportPair)
		require.NotNil(t, transportPair.StreamDialer)
		require.Equal(t, ConnTypeDirect, transportPair.StreamDialer.ConnType)
	})

	t.Run("block", func(t *testing.T) {
		node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp:
  $type: block
udp: null`)
		require.NoError(t, err)

		transportPair, err := provider.Parse(ctx, node)
		require.NoError(t, err)
		require.NotNil(t, transportPair)
		require.NotNil(t, transportPair.StreamDialer)
		require.Equal(t, ConnTypeBlocked, transportPair.StreamDialer.ConnType)

		_, err = transportPair.StreamDialer.Dial(ctx, "example.com:123")
		require.Error(t, err)
		require.Equal(t, "blocked by config", err.Error())
	})
}

func TestParseDirectUDPUsesProvidedListener(t *testing.T) {
	direct := &recordingPacketListener{}
	tp := NewDefaultTransportProvider(&errorStreamDialer{name: "default-tcp"}, nil, direct)
	node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp: {$type: block}
udp: {$type: direct}`)
	require.NoError(t, err)

	transportPair, err := tp.Parse(context.Background(), node)
	require.NoError(t, err)
	require.Equal(t, ConnTypeDirect, transportPair.PacketRelay.ConnType)

	sender, _, err := transportPair.PacketRelay.NewAssociation()
	require.NoError(t, err)
	defer sender.Close()
	err = sender.SendPacket([]byte("hello"), netip.MustParseAddrPort("192.0.2.1:443"))
	require.ErrorContains(t, err, "recording listener")
	require.Equal(t, 1, direct.calls)
}

func TestParseDirectUnsupportedWhenNotProvided(t *testing.T) {
	tp := NewDefaultTransportProvider(nil, nil, nil)
	tests := []struct {
		name   string
		config string
	}{
		{"explicit stream dialer", `{$type: tcpudp, tcp: {$type: direct}, udp: null}`},
		{"implicit stream dialer", `{$type: tcpudp, tcp: null, udp: null}`},
		{"explicit packet listener", `{$type: tcpudp, tcp: {$type: block}, udp: {$type: direct}}`},
		{"implicit packet listener", `{$type: tcpudp, tcp: {$type: block}, udp: null}`},
		{"explicit packet dialer", `{$type: tcpudp, tcp: {$type: block}, udp: {$type: shadowsocks, endpoint: {$type: dial, address: "example.com:1234", dialer: {$type: direct}}, cipher: chacha20-ietf-poly1305, secret: SECRET}}`},
		{"first-supported exhausted", `{$type: tcpudp, tcp: {$type: first-supported, options: [{$type: direct}]}, udp: null}`},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			node, err := configyaml.ParseConfigYAML(tc.config)
			require.NoError(t, err)
			_, err = tp.Parse(context.Background(), node)
			require.ErrorIs(t, err, errors.ErrUnsupported)
		})
	}
}

type recordingPacketListener struct {
	calls int
}

func (l *recordingPacketListener) ListenPacket(ctx context.Context) (net.PacketConn, error) {
	l.calls++
	return nil, errors.New("recording listener")
}

func TestParseBlockUDP(t *testing.T) {
	node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp: {$type: direct}
udp: {$type: block}`)
	require.NoError(t, err)

	transportPair, err := newTestTransportProvider().Parse(context.Background(), node)
	require.NoError(t, err)
	require.Equal(t, ConnTypeBlocked, transportPair.PacketRelay.ConnType)

	sender, _, err := transportPair.PacketRelay.NewAssociation()
	require.NoError(t, err, "sockets are opened lazily")
	defer sender.Close()
	err = sender.SendPacket([]byte("blocked"), netip.MustParseAddrPort("192.0.2.1:443"))
	require.ErrorContains(t, err, "blocked by config")
}

// recordRelay wraps an in-memory DNS responder so a test can observe the
// destination below DNS interception and the health check.
type recordRelay struct {
	packetrelay.PacketRelay
	destinations chan netip.AddrPort
}

func (r recordRelay) NewAssociation() (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
	s, rx, err := r.PacketRelay.NewAssociation()
	if err != nil {
		return nil, nil, err
	}
	return recordSender{s, r.destinations}, rx, nil
}

type recordSender struct {
	packetrelay.PacketSender
	destinations chan<- netip.AddrPort
}

func (s recordSender) SendPacket(p []byte, dst netip.AddrPort) error {
	s.destinations <- dst
	return s.PacketSender.SendPacket(p, dst)
}

type packetHandlerFunc func([]byte, netip.AddrPort) error

func (f packetHandlerFunc) HandlePacket(p []byte, src netip.AddrPort) error { return f(p, src) }

func TestTCPUDPNativeRelay(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		responder, err := dnstruncate.NewPacketRelay()
		require.NoError(t, err)
		destinations := make(chan netip.AddrPort, 4)
		native := &PacketRelay{
			ConnectionProviderInfo: ConnectionProviderInfo{ConnTypeTunneled, "proxy:443"},
			PacketRelay:            recordRelay{responder, destinations},
		}
		parse := NewTCPUDPTransportPairSubParser(
			func(context.Context, configyaml.ConfigNode) (*Dialer[transport.StreamConn], error) {
				return &Dialer[transport.StreamConn]{Dial: (&transport.TCPDialer{}).DialStream}, nil
			},
			func(context.Context, configyaml.ConfigNode) (*PacketRelay, error) { return native, nil },
		)
		pair, err := parse(t.Context(), map[string]any{})
		require.NoError(t, err)
		require.Equal(t, native.ConnectionProviderInfo, pair.PacketRelay.ConnectionProviderInfo)
		send := func(dst netip.AddrPort) {
			s, rx, err := pair.PacketRelay.NewAssociation()
			require.NoError(t, err)
			defer s.Close()
			replies := make(chan netip.AddrPort, 1)
			go rx.ReceivePackets(packetHandlerFunc(func(_ []byte, from netip.AddrPort) error {
				replies <- from
				return nil
			}))
			require.NoError(t, s.SendPacket(make([]byte, 12), dst))
			require.Equal(t, dst, <-replies)
		}
		peer := netip.MustParseAddrPort("192.0.2.1:53")
		send(peer)
		require.Equal(t, peer, <-destinations)
		send(linkLocalDNS)
		require.Empty(t, destinations, "DNS starts in truncation mode")
		pair.PacketRelay.NotifyNetworkChanged()
		synctest.Wait()
		require.Equal(t, netip.MustParseAddrPort("1.1.1.1:53"), <-destinations)
		send(linkLocalDNS)
		require.Contains(t, outlineDNSResolvers, <-destinations)
	})
}

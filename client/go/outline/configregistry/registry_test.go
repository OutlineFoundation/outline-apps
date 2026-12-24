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
	"runtime"
	"testing"
	"time"

	"localhost/client/go/configyaml"
	"golang.getoutline.org/sdk/transport"
	"github.com/stretchr/testify/require"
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

func TestParseIPTableUDP(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the iptable packet listener is not supported on Windows")
	}
	provider := newTestTransportProvider()

	t.Run("direct routes with tunneled fallback are partial", func(t *testing.T) {
		node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp: &vpn
  $type: shadowsocks
  endpoint: example.com:1234
  cipher: chacha20-ietf-poly1305
  secret: SECRET
udp:
  $type: iptable
  table:
    - ips: [157.240.0.0/16, 31.13.64.0/18]
      listener: {$type: direct}
  fallback: *vpn`)
		require.NoError(t, err)

		transportPair, err := provider.Parse(context.Background(), node)
		require.NoError(t, err)
		require.Equal(t, ConnTypeTunneled, transportPair.StreamDialer.ConnType)
		require.Equal(t, ConnTypePartial, transportPair.PacketRelay.ConnType)
	})

	t.Run("uses the provided direct listener", func(t *testing.T) {
		direct := &recordingPacketListener{}
		tp := NewDefaultTransportProvider(&errorStreamDialer{name: "default-tcp"}, nil, direct)
		node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp: {$type: block}
udp:
  $type: iptable
  table:
    - ips: [192.0.2.0/24]
      listener: {$type: direct}`)
		require.NoError(t, err)
		transportPair, err := tp.Parse(context.Background(), node)
		require.NoError(t, err)

		sender, _, err := transportPair.PacketRelay.NewAssociation()
		require.NoError(t, err)
		defer sender.Close()
		err = sender.SendPacket([]byte("hello"), netip.MustParseAddrPort("192.0.2.1:443"))
		require.ErrorContains(t, err, "recording listener")
		require.Equal(t, 1, direct.calls)
	})

	t.Run("routes packets", func(t *testing.T) {
		echo, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
		require.NoError(t, err)
		defer echo.Close()
		go func() {
			buf := make([]byte, 100)
			for {
				n, addr, err := echo.ReadFrom(buf)
				if err != nil {
					return
				}
				echo.WriteTo(buf[:n], addr)
			}
		}()

		node, err := configyaml.ParseConfigYAML(`
$type: tcpudp
tcp: {$type: direct}
udp:
  $type: iptable
  table:
    - ips: [127.0.0.0/8]
      listener: {$type: direct}
  fallback: {$type: block}`)
		require.NoError(t, err)
		transportPair, err := provider.Parse(context.Background(), node)
		require.NoError(t, err)
		require.Equal(t, ConnTypeDirect, transportPair.PacketRelay.ConnType)

		sender, receiver, err := transportPair.PacketRelay.NewAssociation()
		require.NoError(t, err)
		defer sender.Close()

		received := make(chan string, 1)
		go receiver.ReceivePackets(packetHandlerFunc(func(p []byte, source netip.AddrPort) error {
			// The direct listener uses a dual-stack socket, so IPv4 sources may be IPv4-mapped.
			received <- netip.AddrPortFrom(source.Addr().Unmap(), source.Port()).String() + " " + string(p)
			return nil
		}))

		err = sender.SendPacket([]byte("blocked"), netip.MustParseAddrPort("192.0.2.1:443"))
		require.ErrorContains(t, err, "blocked by config")

		echoAddr := echo.LocalAddr().(*net.UDPAddr).AddrPort()
		require.NoError(t, sender.SendPacket([]byte("ping"), echoAddr))
		select {
		case got := <-received:
			require.Equal(t, echoAddr.String()+" ping", got)
		case <-time.After(5 * time.Second):
			t.Fatal("no reply from the direct route")
		}
	})
}

func TestParseIPTableUDPWindows(t *testing.T) {
	provider := newTestTransportProvider()

	t.Run("unsupported on Windows only", func(t *testing.T) {
		node, err := configyaml.ParseConfigYAML(`{$type: tcpudp, tcp: {$type: block}, udp: {$type: iptable, table: [{ips: [192.0.2.0/24], listener: {$type: direct}}]}}`)
		require.NoError(t, err)
		_, err = provider.Parse(context.Background(), node)
		if runtime.GOOS == "windows" {
			require.ErrorIs(t, err, errors.ErrUnsupported)
		} else {
			require.NoError(t, err)
		}
	})

	t.Run("first-supported falls back on Windows", func(t *testing.T) {
		node, err := configyaml.ParseConfigYAML(`
$type: first-supported
options:
  - $type: tcpudp
    tcp: {$type: direct}
    udp:
      $type: iptable
      table:
        - ips: [192.0.2.0/24]
          listener: {$type: direct}
      fallback: {$type: block}
  - $type: tcpudp
    tcp: {$type: direct}
    udp: {$type: block}`)
		require.NoError(t, err)

		transportPair, err := provider.Parse(context.Background(), node)
		require.NoError(t, err)
		if runtime.GOOS == "windows" {
			require.Equal(t, ConnTypeBlocked, transportPair.PacketRelay.ConnType)
		} else {
			require.Equal(t, ConnTypeDirect, transportPair.PacketRelay.ConnType)
		}
	})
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

type packetHandlerFunc func(p []byte, source netip.AddrPort) error

func (f packetHandlerFunc) HandlePacket(p []byte, source netip.AddrPort) error {
	return f(p, source)
}

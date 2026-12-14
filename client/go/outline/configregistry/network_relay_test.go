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
	"context"
	"errors"
	"net"
	"net/netip"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/configyaml"
)

func TestDesktopDNSUsesConfiguredAddress(t *testing.T) {
	dns := netip.MustParseAddrPort("169.254.42.53:53")
	var dialed string
	stop := errors.New("test dial")
	tcp := transport.FuncStreamDialer(func(_ context.Context, address string) (transport.StreamConn, error) {
		dialed = address
		return nil, stop
	})
	for _, kind := range []string{"tcpudp", "basic-access"} {
		t.Run(kind, func(t *testing.T) {
			pl := &recordingPacketListener{}
			parse := NewDesktopTransportParser(dns.Addr(), tcp, nil, pl)
			node, err := configyaml.ParseConfigYAML("$type: " + kind)
			require.NoError(t, err)
			pair, err := parse(t.Context(), node)
			require.NoError(t, err)
			defer pair.PacketRelay.CloseNetwork()
			_, err = pair.DialStream(t.Context(), dns.String())
			require.ErrorIs(t, err, stop)
			require.Contains(t, outlineDNSResolvers, netip.MustParseAddrPort(dialed))
			_, err = pair.DialStream(t.Context(), defaultOutlineDNS().local.String())
			require.ErrorIs(t, err, stop)
			require.Equal(t, defaultOutlineDNS().local.String(), dialed)

			// Before UDP health is established, intercepted DNS gets a local
			// truncated reply. Other traffic opens the injected UDP listener.
			sender, _, err := pair.PacketRelay.NewAssociation()
			require.NoError(t, err)
			defer sender.Close()
			require.NoError(t, sender.SendPacket(make([]byte, 12), dns))
			require.Zero(t, pl.calls)
			require.ErrorContains(t, sender.SendPacket(make([]byte, 12), defaultOutlineDNS().local), "recording listener")
		})
	}
}

func TestDesktopNetworkChange(t *testing.T) {
	var calls atomic.Int32
	started := make(chan struct{})
	nextDial := errors.New("new direct path")
	tcp := transport.FuncStreamDialer(func(ctx context.Context, _ string) (transport.StreamConn, error) {
		if calls.Add(1) == 1 {
			close(started)
			<-ctx.Done()
			return nil, ctx.Err()
		}
		return nil, nextDial
	})
	parse := NewDesktopTransportParser(defaultOutlineDNS().local.Addr(), tcp, nil, &recordingPacketListener{})
	cfg, err := configyaml.ParseConfigYAML(`$type: tcpudp`)
	require.NoError(t, err)
	pair, err := parse(t.Context(), cfg)
	require.NoError(t, err)
	defer pair.PacketRelay.CloseNetwork()
	dial := make(chan error, 1)
	go func() { _, err := pair.DialStream(t.Context(), ""); dial <- err }()
	<-started
	sender, receiver, err := pair.PacketRelay.NewAssociation()
	require.NoError(t, err)
	received := make(chan struct{})
	go func() { receiver.ReceivePackets(nil); close(received) }()

	pair.PacketRelay.CloseNetwork()
	select {
	case err := <-dial:
		require.ErrorIs(t, err, context.Canceled)
	case <-time.After(time.Second):
		t.Fatal("dial outlived its network")
	}
	select {
	case <-received:
	case <-time.After(time.Second):
		t.Fatal("old UDP receiver is still open")
	}
	require.ErrorIs(t, sender.SendPacket(nil, netip.AddrPort{}), packetrelay.ErrClosed)
	sender.Close()
	_, err = pair.DialStream(t.Context(), "")
	require.ErrorIs(t, err, net.ErrClosed)
	_, _, err = pair.PacketRelay.NewAssociation()
	require.ErrorIs(t, err, net.ErrClosed)

	// Resume using the exact same parsed TCP dialer and packet relay.
	pair.PacketRelay.NotifyNetworkChanged()
	_, err = pair.DialStream(t.Context(), "")
	require.ErrorIs(t, err, nextDial)
	fresh, _, err := pair.PacketRelay.NewAssociation()
	require.NoError(t, err)
	require.NoError(t, fresh.Close())
}

func TestRefreshDirectEndpoints(t *testing.T) {
	names := make(directEndpoints)
	tcp := names.prepare("proxy.example:443")
	udp := names.prepare("proxy.example:443")
	literal := names.prepare("192.0.2.2:123")
	for _, address := range []string{"192.0.2.1:443", "192.0.2.9:443"} {
		calls := 0
		names.refresh(func(name string) string {
			require.Equal(t, "proxy.example:443", name)
			calls++
			return address
		})
		require.Equal(t, 1, calls)
		require.Equal(t, address, tcp())
		require.Equal(t, address, udp())
		require.Equal(t, "192.0.2.2:123", literal())
	}
}

// The first network answers its DNS probe after the second network has already
// failed. Further attempts to send to UDP on the second network return an error.
type delayedUDPProbe struct {
	release chan struct{}
	calls   atomic.Int32
}

func (p *delayedUDPProbe) ListenPacket(context.Context) (net.PacketConn, error) {
	if p.calls.Add(1) == 1 {
		<-p.release
		return new(probeEcho), nil
	}
	return nil, errors.New("UDP blocked on the current gateway")
}

type probeEcho struct {
	net.PacketConn
	dest net.Addr
}

func (p *probeEcho) WriteTo(b []byte, dest net.Addr) (int, error) {
	p.dest = dest
	return len(b), nil
}
func (p *probeEcho) ReadFrom([]byte) (int, net.Addr, error) { return 1, p.dest, nil }
func (*probeEcho) SetDeadline(time.Time) error              { return nil }
func (*probeEcho) Close() error                             { return nil }

func TestLateUDPProbeKeepsCurrentDNSPolicy(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		pl := &delayedUDPProbe{release: make(chan struct{})}
		node, err := configyaml.ParseConfigYAML(`$type: tcpudp`)
		require.NoError(t, err)
		pair, err := NewDefaultTransportProvider(&transport.TCPDialer{}, nil, pl).Parse(t.Context(), node)
		require.NoError(t, err)
		pair.PacketRelay.NotifyNetworkChanged()
		synctest.Wait() // first probe is blocked
		pair.PacketRelay.NotifyNetworkChanged()
		synctest.Wait() // second probe has failed
		close(pl.release)
		synctest.Wait() // stale probe has succeeded
		sender, _, err := pair.PacketRelay.NewAssociation()
		require.NoError(t, err)
		defer sender.Close()
		// The local truncation relay accepts this DNS query. Forwarding it
		// would call the blocked listener a third time and fail.
		require.NoError(t, sender.SendPacket(make([]byte, 12), defaultOutlineDNS().local))
		require.Equal(t, int32(2), pl.calls.Load())
	})
}

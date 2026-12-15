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

package iptable

import (
	"context"
	"errors"
	"net/netip"
	"sync"
	"testing"
	"testing/synctest"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/network/packetrelay"
)

type reply struct {
	data []byte
	src  netip.AddrPort
	err  error
}

type testChild struct {
	sent    chan netip.AddrPort
	replies chan reply
	done    chan struct{}
	once    sync.Once
}

func testRoute() (*Route, <-chan *testChild) {
	opened := make(chan *testChild, 8)
	return &Route{Open: func(context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
		c := &testChild{sent: make(chan netip.AddrPort, 16), replies: make(chan reply), done: make(chan struct{})}
		opened <- c
		return c, c, nil
	}}, opened
}

func (c *testChild) SendPacket(_ []byte, dst netip.AddrPort) error {
	c.sent <- dst
	return nil
}

func (c *testChild) ReceivePackets(h packetrelay.PacketHandler) error {
	for {
		select {
		case p := <-c.replies:
			if p.err != nil {
				return p.err
			}
			if err := h.HandlePacket(p.data, p.src); err != nil {
				return err
			}
		case <-c.done:
			return packetrelay.ErrClosed
		}
	}
}

func (c *testChild) Close() error { c.once.Do(func() { close(c.done) }); return nil }

type handlerFunc func([]byte, netip.AddrPort) error

func (f handlerFunc) HandlePacket(p []byte, src netip.AddrPort) error { return f(p, src) }

func TestPacketRelayRoutesAndRecovers(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		wide, wideOpens := testRoute()
		narrow, narrowOpens := testRoute()
		fallback, fallbackOpens := testRoute()
		table := NewIPTable[*Route]()
		require.NoError(t, table.AddPrefix(netip.MustParsePrefix("10.0.0.0/8"), wide))
		require.NoError(t, table.AddPrefix(netip.MustParsePrefix("10.1.0.0/16"), narrow))
		require.NoError(t, table.AddPrefix(netip.MustParsePrefix("2001:db8::/32"), narrow))
		r := &PacketRelay{Table: table, Fallback: fallback}
		s, rx, err := r.NewAssociation()
		require.NoError(t, err)
		defer s.Close()
		send := func(dst string) netip.AddrPort {
			addr := netip.MustParseAddrPort(dst)
			require.NoError(t, s.SendPacket(nil, addr))
			return addr
		}
		n := send("[::ffff:10.1.2.3]:53")
		child := <-narrowOpens
		require.Equal(t, n, <-child.sent)
		require.Equal(t, send("[2001:db8::1]:443"), <-child.sent)
		require.Empty(t, narrowOpens)
		require.Empty(t, wideOpens)
		require.Empty(t, fallbackOpens)

		w := send("10.2.3.4:53")
		sibling := <-wideOpens
		require.Equal(t, w, <-sibling.sent)
		f := send("192.0.2.1:53")
		fallbackChild := <-fallbackOpens
		require.Equal(t, f, <-fallbackChild.sent)
		// An uncontacted peer may reply on either socket.
		received := make(chan reply, 2)
		stopped := make(chan error, 1)
		go func() {
			stopped <- rx.ReceivePackets(handlerFunc(func(p []byte, src netip.AddrPort) error {
				received <- reply{data: append([]byte(nil), p...), src: src}
				return nil
			}))
		}()
		peer := netip.MustParseAddrPort("203.0.113.8:8080")
		for _, c := range []*testChild{child, sibling} {
			c.replies <- reply{data: []byte("hello"), src: peer}
			got := <-received
			require.Equal(t, peer, got.src)
			require.Equal(t, "hello", string(got.data))
		}
		child.replies <- reply{err: errors.New("child failed")}
		synctest.Wait()
		<-child.done
		require.Equal(t, send("10.2.3.5:53"), <-sibling.sent)
		require.Empty(t, wideOpens)
		send("10.1.2.3:53")
		<-narrowOpens

		s2, _, err := r.NewAssociation()
		require.NoError(t, err)
		require.NoError(t, s2.SendPacket(nil, w))
		separate := <-wideOpens
		require.NotSame(t, sibling, separate)
		require.NoError(t, s2.Close())
		require.NoError(t, s.Close())
		require.ErrorIs(t, <-stopped, packetrelay.ErrClosed)
		require.ErrorIs(t, s.SendPacket(nil, w), packetrelay.ErrClosed)
	})
}

func TestPacketRelayConcurrentOpensAndClose(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		started := make(chan struct{}, 3)
		slow, slowOpens := testRoute()
		open := slow.Open
		gate := make(chan struct{})
		slow.Open = func(ctx context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
			started <- struct{}{}
			select {
			case <-gate:
				return open(ctx)
			case <-ctx.Done():
				return nil, nil, ctx.Err()
			}
		}
		fast, fastOpens := testRoute()
		table := NewIPTable[*Route]()
		require.NoError(t, table.AddPrefix(netip.MustParsePrefix("10.0.0.0/8"), slow))
		router := &PacketRelay{Table: table, Fallback: fast}
		s, _, _ := router.NewAssociation()
		dst := netip.MustParseAddrPort("10.0.0.1:53")
		writes := make(chan error, 2)
		for range 2 {
			go func() { writes <- s.SendPacket(nil, dst) }()
		}
		<-started
		synctest.Wait()
		require.Empty(t, started, "one initial open per route")
		require.NoError(t, s.SendPacket(nil, netip.MustParseAddrPort("192.0.2.1:53")))
		<-fastOpens
		close(gate)
		require.NoError(t, <-writes)
		require.NoError(t, <-writes)
		<-slowOpens
		require.Empty(t, slowOpens)
		require.NoError(t, s.Close())

		gate = make(chan struct{})
		s, _, _ = router.NewAssociation()
		go func() { writes <- s.SendPacket(nil, dst) }()
		<-started
		require.NoError(t, s.Close())
		require.ErrorIs(t, <-writes, packetrelay.ErrClosed)
	})
}

func TestPacketRelayHandlerErrorAndMissingRoute(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		route, opens := testRoute()
		table := NewIPTable[*Route]()
		require.NoError(t, table.AddPrefix(netip.MustParsePrefix("192.0.2.0/24"), route))
		router := &PacketRelay{Table: table}
		s, rx, _ := router.NewAssociation()
		require.ErrorContains(t, s.SendPacket(nil, netip.MustParseAddrPort("198.51.100.1:53")), "no UDP route")
		dst := netip.MustParseAddrPort("192.0.2.1:53")
		require.NoError(t, s.SendPacket(nil, dst))
		c := <-opens
		failure := errors.New("application stopped reading")
		go func() { c.replies <- reply{src: dst} }()
		require.ErrorIs(t, rx.ReceivePackets(handlerFunc(func([]byte, netip.AddrPort) error { return failure })), failure)
		<-c.done
		require.ErrorIs(t, s.SendPacket(nil, dst), packetrelay.ErrClosed)
	})
}

func TestPacketRelayLateOpen(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		route, opened := testRoute()
		open := route.Open
		started, release := make(chan struct{}), make(chan struct{})
		// A native relay may have a context-free NewAssociation method.
		route.Open = func(ctx context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
			close(started)
			<-release
			return open(ctx)
		}
		router := &PacketRelay{Fallback: route}
		s, _, _ := router.NewAssociation()
		writer := make(chan error, 1)
		go func() { writer <- s.SendPacket(nil, netip.MustParseAddrPort("192.0.2.1:53")) }()
		<-started
		require.NoError(t, s.Close())
		require.ErrorIs(t, <-writer, packetrelay.ErrClosed)
		close(release)
		lateChild := <-opened
		<-lateChild.done
	})
}

type discardSender struct{ packetrelay.PacketSender }

func (discardSender) SendPacket([]byte, netip.AddrPort) error { return nil }

func BenchmarkPacketRelay(b *testing.B) {
	route, opened := testRoute()
	open := route.Open
	route.Open = func(ctx context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
		s, rx, err := open(ctx)
		return discardSender{s}, rx, err
	}
	table := NewIPTable[*Route]()
	_ = table.AddPrefix(netip.MustParsePrefix("192.0.2.0/24"), route)
	router := &PacketRelay{Table: table}
	dst := netip.MustParseAddrPort("192.0.2.1:443")
	datagram := make([]byte, 1200)
	s, rx, _ := router.NewAssociation()
	defer s.Close()
	require.NoError(b, s.SendPacket(datagram, dst))
	child := <-opened
	received := make(chan struct{})
	go rx.ReceivePackets(handlerFunc(func([]byte, netip.AddrPort) error { received <- struct{}{}; return nil }))
	b.Run("send", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			if err := s.SendPacket(datagram, dst); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("receive", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			child.replies <- reply{data: datagram, src: dst}
			<-received
		}
	})
}

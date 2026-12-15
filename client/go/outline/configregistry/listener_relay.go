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
	"io"
	"net"
	"net/netip"
	"sync"
	"time"

	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
)

const udpIdleTimeout = 30 * time.Second

func newListenerRelay(listener transport.PacketListener, info ConnectionProviderInfo) (*PacketRelay, error) {
	relay, err := packetrelay.NewPacketRelayFromPacketListener(listener, udpIdleTimeout)
	if err != nil {
		return nil, err
	}
	return &PacketRelay{
		ConnectionProviderInfo: info,
		PacketRelay:            relay,
		// The parent association owns the idle timeout, so activity on
		// another route keeps this socket open.
		openChild: func(ctx context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
			conn, err := listener.ListenPacket(ctx)
			if err != nil {
				return nil, nil, err
			}
			a := &listenerAssociation{conn}
			return a, a, nil
		},
	}, nil
}

type listenerAssociation struct {
	conn net.PacketConn
}

func (a *listenerAssociation) Close() error { return a.conn.Close() }

func (a *listenerAssociation) SendPacket(p []byte, dst netip.AddrPort) error {
	_, err := a.conn.WriteTo(p, net.UDPAddrFromAddrPort(dst))
	if errors.Is(err, net.ErrClosed) {
		return packetrelay.ErrClosed
	}
	return err
}

// Read whole datagrams: UDP ReadFrom can silently truncate to a short buffer.
// Each active receiver borrows one buffer for its entire receive loop.
type udpPacketBuffer [65535]byte

var routeBuffers = sync.Pool{New: func() any { return new(udpPacketBuffer) }}

func (a *listenerAssociation) ReceivePackets(h packetrelay.PacketHandler) error {
	buf := routeBuffers.Get().(*udpPacketBuffer)
	defer routeBuffers.Put(buf)
	for {
		n, from, err := a.conn.ReadFrom(buf[:])
		if errors.Is(err, io.ErrShortBuffer) {
			continue
		}
		if err != nil {
			return err
		}
		var src netip.AddrPort
		if udp, ok := from.(*net.UDPAddr); ok {
			src = udp.AddrPort()
		} else {
			src, err = netip.ParseAddrPort(from.String())
			if err != nil {
				return err
			}
		}
		if err := h.HandlePacket(buf[:n], src); err != nil {
			return err
		}
	}
}

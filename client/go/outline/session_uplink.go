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

//go:build windows || linux

package outline

import (
	"context"
	"errors"
	"net/netip"
	"sync"
	"sync/atomic"

	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
)

// sessionUplink is the dialer and packet relay installed in lwIP. The routing
// controller selects the client. Each new flow reads that selection independently.
type sessionUplink struct {
	active atomic.Pointer[Client]
}

// setClient takes ownership of a started client. Passing nil blocks new flows.
// Ending the old session retires its pending dials and UDP associations. TCP
// streams that have already connected keep their sockets.
func (u *sessionUplink) setClient(client *Client) {
	if old := u.active.Swap(client); old != nil {
		old.EndSession()
	}
}

func (u *sessionUplink) DialStream(ctx context.Context, address string) (transport.StreamConn, error) {
	c := u.active.Load()
	if c == nil {
		return nil, errors.New("no VPN uplink")
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	stop := context.AfterFunc(c.sessionCtx, cancel)
	defer stop()
	if err := c.sessionCtx.Err(); err != nil {
		return nil, err
	}
	return c.DialStream(ctx, address)
}

func (u *sessionUplink) NewAssociation() (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
	c := u.active.Load()
	if c == nil {
		return nil, nil, errors.New("no VPN uplink")
	}
	sender, receiver, err := c.NewAssociation()
	if err != nil {
		return nil, nil, err
	}
	// Closing the sender wakes the receiver and releases lwIP's mapping for
	// this source port. The same application socket can then use the next uplink.
	closeSender := sync.OnceValue(sender.Close)
	stop := context.AfterFunc(c.sessionCtx, func() { closeSender() })
	return &uplinkSender{sender, c.sessionCtx, closeSender, stop}, receiver, nil
}

type uplinkSender struct {
	packetrelay.PacketSender
	ctx       context.Context
	closeOnce func() error
	detach    func() bool
}

func (s *uplinkSender) SendPacket(p []byte, dst netip.AddrPort) error {
	if s.ctx.Err() != nil {
		return packetrelay.ErrClosed
	}
	return s.PacketSender.SendPacket(p, dst)
}

// Close unregisters the association when lwIP releases it before a handoff.
func (s *uplinkSender) Close() error {
	s.detach()
	return s.closeOnce()
}

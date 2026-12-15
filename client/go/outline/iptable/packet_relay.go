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
	"fmt"
	"net/netip"
	"sync"

	"golang.getoutline.org/sdk/network/packetrelay"
)

// Route opens a child association. The context bounds establishment. The
// parent owns the returned sender until the route fails or the parent closes.
type Route struct {
	Open func(context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error)
}

// PacketRelay routes each send by longest prefix. Prefixes sharing a Route
// share one child association per application socket.
type PacketRelay struct {
	Table    IPTable[*Route]
	Fallback *Route
}

func (r *PacketRelay) NewAssociation() (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
	ctx, cancel := context.WithCancelCause(context.Background())
	a := &association{
		router:       r,
		ctx:          ctx,
		cancel:       cancel,
		routes:       make(map[*Route]*child),
		handlerReady: make(chan struct{}),
	}
	return a, a, nil
}

type child struct {
	ready  chan struct{} // sender and err are immutable after ready closes.
	sender packetrelay.PacketSender
	err    error
}

type association struct {
	router *PacketRelay
	ctx    context.Context
	cancel context.CancelCauseFunc

	mu           sync.Mutex
	routes       map[*Route]*child
	handler      packetrelay.PacketHandler
	handlerReady chan struct{}
	readers      sync.WaitGroup
}

func (a *association) SendPacket(p []byte, dst netip.AddrPort) error {
	if a.ctx.Err() != nil {
		return packetrelay.ErrClosed
	}
	route := a.router.Fallback
	if a.router.Table != nil {
		if match := a.router.Table.Lookup(dst.Addr().Unmap()); match != nil {
			route = match
		}
	}
	if route == nil {
		return fmt.Errorf("no UDP route for %v", dst)
	}
	s, err := a.sender(route)
	if err != nil {
		return err
	}
	return s.SendPacket(p, dst)
}

func (a *association) sender(route *Route) (packetrelay.PacketSender, error) {
	a.mu.Lock()
	if a.routes == nil {
		a.mu.Unlock()
		return nil, packetrelay.ErrClosed
	}
	c := a.routes[route]
	if c == nil {
		c = &child{ready: make(chan struct{})}
		a.routes[route] = c
		go a.openAndReceive(route, c)
	} else if c.sender != nil {
		s := c.sender
		a.mu.Unlock()
		return s, nil
	}
	a.mu.Unlock()
	select {
	case <-c.ready:
		return c.sender, c.err
	case <-a.ctx.Done():
		return nil, packetrelay.ErrClosed
	}
}

func (a *association) openAndReceive(route *Route, c *child) {
	s, rx, err := route.Open(a.ctx)
	a.mu.Lock()
	if a.routes == nil {
		err = packetrelay.ErrClosed
	}
	c.err = err
	if err == nil {
		c.sender = s
		a.readers.Add(1)
	} else {
		delete(a.routes, route)
	}
	close(c.ready)
	a.mu.Unlock()
	if err != nil {
		if s != nil {
			_ = s.Close()
		}
		return
	}
	defer a.readers.Done()
	select {
	case <-a.handlerReady:
		_ = rx.ReceivePackets(a)
	case <-a.ctx.Done():
	}
	a.mu.Lock()
	owned := a.routes[route] == c
	if owned {
		delete(a.routes, route)
	}
	a.mu.Unlock()
	if owned {
		_ = c.sender.Close()
	}
}

// HandlePacket borrows the child's buffer for the duration of the callback.
// A handler error terminates the parent. A child read error retires that child.
func (a *association) HandlePacket(p []byte, src netip.AddrPort) error {
	if a.ctx.Err() != nil {
		return packetrelay.ErrClosed
	}
	err := a.handler.HandlePacket(p, src)
	if err != nil {
		_ = a.closeWith(err)
	}
	return err
}

func (a *association) ReceivePackets(h packetrelay.PacketHandler) error {
	a.mu.Lock()
	if a.routes == nil {
		a.mu.Unlock()
		return context.Cause(a.ctx)
	}
	if h == nil || a.handler != nil {
		a.mu.Unlock()
		return errors.New("expected one packet handler per association")
	}
	a.handler = h
	close(a.handlerReady)
	a.mu.Unlock()
	<-a.ctx.Done()
	a.readers.Wait()
	return context.Cause(a.ctx)
}

func (a *association) Close() error { return a.closeWith(packetrelay.ErrClosed) }

func (a *association) closeWith(cause error) error {
	a.mu.Lock()
	if a.routes == nil {
		a.mu.Unlock()
		return packetrelay.ErrClosed
	}
	active := a.routes
	a.routes = nil
	a.cancel(cause)
	a.mu.Unlock()

	var errs []error
	for _, c := range active {
		if c.sender != nil {
			errs = append(errs, c.sender.Close())
		}
	}
	return errors.Join(errs...)
}

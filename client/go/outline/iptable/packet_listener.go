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
	"io"
	"net"
	"os"
	"sync"
	"time"

	"golang.getoutline.org/sdk/transport"
)

// readBufferSize is the size of the buffers that route sockets read packets into. Packets
// must be smaller than this, and larger ones are dropped.
// It matches the UDP buffer size of the SDK's Shadowsocks packet listener.
const readBufferSize = 16 * 1024

// readBufferPool holds the buffers route sockets read packets into, so they are reused across
// packets, route sockets and connections. It stores *[]byte to avoid allocating on Put.
var readBufferPool = sync.Pool{New: func() any {
	buf := make([]byte, readBufferSize)
	return &buf
}}

// PacketListener is a [transport.PacketListener] that routes each outgoing packet
// based on its destination IP address using an [IPTable].
// If a specific route is found in the table, the corresponding listener is used.
// Otherwise, the fallback listener (if set) is used.
//
// Each [net.PacketConn] returned by ListenPacket opens at most one socket per route,
// the first time a packet is sent through that route, and merges the packets received
// on all of them. An incoming packet is dropped unless its source address selects the
// same listener it arrived on, using the same lookup as for outgoing destinations.
//
// The listeners in the table and the fallback must be comparable (for example, pointers),
// because they identify the per-route sockets.
type PacketListener struct {
	table    IPTable[transport.PacketListener]
	fallback transport.PacketListener
}

var _ transport.PacketListener = (*PacketListener)(nil)

// NewPacketListener creates a new [PacketListener].
// If the provided table is nil, a new empty table will be created internally.
func NewPacketListener(table IPTable[transport.PacketListener], fallback transport.PacketListener) (*PacketListener, error) {
	if table == nil {
		table = NewIPTable[transport.PacketListener]()
	}
	return &PacketListener{
		table:    table,
		fallback: fallback,
	}, nil
}

// ListenPacket implements [transport.PacketListener]. It doesn't open any sockets until
// the first packet is sent.
func (l *PacketListener) ListenPacket(ctx context.Context) (net.PacketConn, error) {
	openCtx, cancelOpens := context.WithCancel(context.Background())
	return &routingPacketConn{
		listener:      l,
		openCtx:       openCtx,
		cancelOpens:   cancelOpens,
		routes:        make(map[transport.PacketListener]net.PacketConn),
		packets:       make(chan receivedPacket),
		done:          make(chan struct{}),
		readDeadline:  newDeadline(),
		writeDeadline: newDeadline(),
	}, nil
}

// receivedPacket is a packet read by a route socket. ReadFrom returns buf to readBufferPool.
type receivedPacket struct {
	buf  *[]byte
	n    int
	addr net.Addr
	err  error
}

// routingPacketConn is the [net.PacketConn] returned by [PacketListener.ListenPacket].
//
// WriteTo selects the route for the destination and sends the packet through the route's socket,
// opening it on first use. Each route socket has a readLoop that hands matching incoming packets
// to ReadFrom through the packets channel.
type routingPacketConn struct {
	listener *PacketListener

	packets chan receivedPacket
	// done is closed by Close.
	done chan struct{}
	// openCtx bounds the opening of route sockets. Close cancels it.
	openCtx     context.Context
	cancelOpens context.CancelFunc
	// readDeadline is enforced by ReadFrom. writeDeadline bounds route socket opens, and is also
	// applied to every route socket.
	readDeadline  *deadline
	writeDeadline *deadline

	// mu protects closed and routes, and keeps the write deadline of route sockets consistent.
	mu     sync.Mutex
	closed bool
	routes map[transport.PacketListener]net.PacketConn
}

var _ net.PacketConn = (*routingPacketConn)(nil)

// WriteTo implements [net.PacketConn]. It sends the packet through the socket of the route
// selected for addr, opening that socket first if needed.
func (c *routingPacketConn) WriteTo(p []byte, addr net.Addr) (int, error) {
	if addr == nil {
		return 0, errors.New("missing destination address")
	}
	listener, ok := lookupInTable(c.listener.table, c.listener.fallback, addr.String())
	if !ok {
		return 0, fmt.Errorf("no listener available for address %v", addr)
	}
	conn, err := c.routeConn(listener)
	if err != nil {
		return 0, err
	}
	return conn.WriteTo(p, addr)
}

// routeConn returns the socket for the route of listener, opening it if needed.
func (c *routingPacketConn) routeConn(listener transport.PacketListener) (net.PacketConn, error) {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return nil, net.ErrClosed
	}
	if conn, ok := c.routes[listener]; ok {
		c.mu.Unlock()
		return conn, nil
	}
	c.mu.Unlock()

	// Don't hold the lock while opening the socket, since it may involve network operations.
	// The open is canceled by Close, or when the write deadline passes, including changes to it.
	ctx, cancel := context.WithCancelCause(c.openCtx)
	defer cancel(nil)
	go func(expired <-chan struct{}) {
		select {
		case <-expired:
			cancel(os.ErrDeadlineExceeded)
		case <-ctx.Done():
		}
	}(c.writeDeadline.expired())
	conn, err := listener.ListenPacket(ctx)
	if err != nil {
		if c.isClosed() {
			return nil, net.ErrClosed
		}
		if errors.Is(context.Cause(ctx), os.ErrDeadlineExceeded) {
			return nil, fmt.Errorf("failed to open route socket: %w: %w", os.ErrDeadlineExceeded, err)
		}
		return nil, err
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		conn.Close()
		return nil, net.ErrClosed
	}
	if existing, ok := c.routes[listener]; ok {
		// Another write opened the same route concurrently.
		conn.Close()
		return existing, nil
	}
	if t := c.writeDeadline.time(); !t.IsZero() {
		if err := conn.SetWriteDeadline(t); err != nil {
			conn.Close()
			return nil, err
		}
	}
	c.routes[listener] = conn
	go c.readLoop(listener, conn)
	return conn, nil
}

// readLoop hands matching packets received on a route socket to ReadFrom. It stops when the
// routingPacketConn is closed or the socket returns an error, which is also handed over.
func (c *routingPacketConn) readLoop(listener transport.PacketListener, conn net.PacketConn) {
	for {
		buf := readBufferPool.Get().(*[]byte)
		n, addr, err := conn.ReadFrom(*buf)
		if err == nil {
			var sourceListener transport.PacketListener
			if addr != nil {
				sourceListener, _ = lookupInTable(c.listener.table, c.listener.fallback, addr.String())
			}
			if sourceListener != listener {
				readBufferPool.Put(buf)
				continue
			}
		}
		select {
		case c.packets <- receivedPacket{buf: buf, n: n, addr: addr, err: err}:
		case <-c.done:
			readBufferPool.Put(buf)
			return
		}
		if err != nil {
			// Forget the broken socket, so the next write through this route opens a new one.
			c.mu.Lock()
			if c.routes[listener] == conn {
				delete(c.routes, listener)
			}
			c.mu.Unlock()
			conn.Close()
			return
		}
	}
}

// ReadFrom implements [net.PacketConn]. It returns the next packet received on any route socket.
func (c *routingPacketConn) ReadFrom(p []byte) (int, net.Addr, error) {
	if c.isClosed() {
		return 0, nil, net.ErrClosed
	}
	// Check the deadline first, since select picks randomly when a packet is also ready.
	if isChanClosed(c.readDeadline.expired()) {
		return 0, nil, os.ErrDeadlineExceeded
	}
	select {
	case packet := <-c.packets:
		received := (*packet.buf)[:packet.n]
		n := copy(p, received)
		// UDP sockets truncate packets that don't fit without reporting an error, so a packet that
		// fills the read buffer may have been truncated.
		truncated := packet.n == len(*packet.buf) || n < len(received)
		readBufferPool.Put(packet.buf)
		if packet.err != nil && c.isClosed() {
			// The route socket failed because Close closed it.
			return 0, nil, net.ErrClosed
		}
		if packet.err == nil && truncated {
			// Like the Shadowsocks PacketConn, report truncation so callers can drop the packet.
			return n, packet.addr, io.ErrShortBuffer
		}
		return n, packet.addr, packet.err
	case <-c.readDeadline.expired():
		return 0, nil, os.ErrDeadlineExceeded
	case <-c.done:
		return 0, nil, net.ErrClosed
	}
}

func (c *routingPacketConn) isClosed() bool {
	select {
	case <-c.done:
		return true
	default:
		return false
	}
}

// Close implements [net.PacketConn]. It closes all route sockets, cancels pending route
// opens and unblocks ReadFrom.
func (c *routingPacketConn) Close() error {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return net.ErrClosed
	}
	c.closed = true
	close(c.done)
	c.cancelOpens()
	routes := c.routes
	c.routes = nil
	c.mu.Unlock()

	var errs []error
	for _, conn := range routes {
		if err := conn.Close(); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// LocalAddr implements [net.PacketConn]. There's no single local address, since each route
// has its own socket, so it returns an unspecified UDP address.
func (c *routingPacketConn) LocalAddr() net.Addr {
	return &net.UDPAddr{}
}

// SetDeadline implements [net.PacketConn].
func (c *routingPacketConn) SetDeadline(t time.Time) error {
	if err := c.SetReadDeadline(t); err != nil {
		return err
	}
	return c.SetWriteDeadline(t)
}

// SetReadDeadline implements [net.PacketConn].
func (c *routingPacketConn) SetReadDeadline(t time.Time) error {
	if c.isClosed() {
		return net.ErrClosed
	}
	c.readDeadline.set(t)
	return nil
}

// SetWriteDeadline implements [net.PacketConn]. The deadline also applies to route sockets
// being opened or opened later.
func (c *routingPacketConn) SetWriteDeadline(t time.Time) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return net.ErrClosed
	}
	c.writeDeadline.set(t)
	var errs []error
	for _, conn := range c.routes {
		if err := conn.SetWriteDeadline(t); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// deadline is a deadline that can be waited on. Waiters on [deadline.expired] follow changes
// to the deadline made while they wait.
type deadline struct {
	mu    sync.Mutex
	t     time.Time
	timer *time.Timer
	// done is closed when the deadline passes. It's replaced when a passed deadline is moved
	// to the future or cleared.
	done chan struct{}
}

func newDeadline() *deadline {
	return &deadline{done: make(chan struct{})}
}

// set sets the deadline. The zero value means no deadline.
func (d *deadline) set(t time.Time) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.t = t
	if d.timer != nil && !d.timer.Stop() {
		// The timer fired, so wait until it closes done.
		<-d.done
	}
	d.timer = nil

	passed := isChanClosed(d.done)
	remaining := time.Until(t)
	if !t.IsZero() && remaining <= 0 {
		if !passed {
			close(d.done)
		}
		return
	}
	if passed {
		d.done = make(chan struct{})
	}
	if !t.IsZero() {
		done := d.done
		d.timer = time.AfterFunc(remaining, func() { close(done) })
	}
}

// time returns the deadline.
func (d *deadline) time() time.Time {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.t
}

// expired returns a channel that is closed when the deadline passes.
func (d *deadline) expired() <-chan struct{} {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.done
}

func isChanClosed(c <-chan struct{}) bool {
	select {
	case <-c:
		return true
	default:
		return false
	}
}

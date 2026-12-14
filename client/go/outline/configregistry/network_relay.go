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
	"net"
	"net/netip"
	"sync"

	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/configyaml"
)

// NewDesktopTransportParser wires the direct components once for a session.
// The returned transport refreshes first-hop DNS and retires flows on network changes.
func NewDesktopTransportParser(dnsAddress netip.Addr, sd transport.StreamDialer, pd transport.PacketDialer, pl transport.PacketListener) configyaml.ParseFunc[*TransportPair] {
	return func(ctx context.Context, config configyaml.ConfigNode) (*TransportPair, error) {
		endpoints := make(directEndpoints)
		parser := newTransportProvider(sd, pd, pl, endpoints, outlineDNS{netip.AddrPortFrom(dnsAddress, 53)}.wrapTransportPair)
		pair, err := parser.Parse(ctx, config)
		if err != nil {
			return nil, err
		}
		// Decorate the composed relay so UDP carried over a stream also retires.
		// The registry's direct socket components stay wired into the parsed graph.
		network := &networkRelay{relay: pair.PacketRelay.PacketRelay}
		network.reset(true)
		stream, packets := *pair.StreamDialer, *pair.PacketRelay
		stream.Dial = func(ctx context.Context, address string) (transport.StreamConn, error) {
			return network.dial(ctx, address, pair.StreamDialer.Dial)
		}
		packets.PacketRelay = network
		packets.NotifyNetworkChanged = func() {
			network.reset(false)
			endpoints.refresh(resolveEndpoint)
			pair.PacketRelay.NotifyNetworkChanged()
			network.reset(true)
		}
		packets.CloseNetwork = func() { network.reset(false) }
		return &TransportPair{&stream, &packets}, nil
	}
}

// networkRelay owns the pending dials and UDP associations for the current
// network. A gateway change leaves already-established TCP streams alone.
type networkRelay struct {
	mu      sync.Mutex
	ctx     context.Context
	cancel  context.CancelFunc
	relay   packetrelay.PacketRelay
	senders map[*networkSender]struct{}
}

// reset stops pending dials and closes the old senders so lwIP releases their
// source ports. New flows can start as soon as the network is available.
func (r *networkRelay) reset(available bool) {
	r.mu.Lock()
	if r.cancel != nil {
		r.cancel()
	}
	old := r.senders
	r.ctx, r.cancel, r.senders = nil, nil, nil
	if available {
		r.ctx, r.cancel = context.WithCancel(context.Background())
		r.senders = make(map[*networkSender]struct{})
	}
	r.mu.Unlock()
	for sender := range old {
		sender.closeOnce()
	}
}

func (r *networkRelay) dial(ctx context.Context, address string, dial DialFunc[transport.StreamConn]) (transport.StreamConn, error) {
	r.mu.Lock()
	network := r.ctx
	r.mu.Unlock()
	if network == nil {
		return nil, net.ErrClosed
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	stop := context.AfterFunc(network, cancel)
	defer stop()
	if err := network.Err(); err != nil {
		return nil, err
	}
	return dial(ctx, address)
}

func (r *networkRelay) NewAssociation() (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.ctx == nil {
		return nil, nil, net.ErrClosed
	}
	// Both DNS policies allocate their sender here and open sockets lazily on send.
	sender, receiver, err := r.relay.NewAssociation()
	if err != nil {
		return nil, nil, err
	}
	s := &networkSender{sender, r, sync.OnceValue(sender.Close)}
	r.senders[s] = struct{}{}
	return s, receiver, nil
}

type networkSender struct {
	packetrelay.PacketSender
	owner     *networkRelay
	closeOnce func() error
}

func (s *networkSender) Close() error {
	s.owner.mu.Lock()
	delete(s.owner.senders, s)
	s.owner.mu.Unlock()
	return s.closeOnce()
}

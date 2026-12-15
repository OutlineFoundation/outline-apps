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
	"encoding/json"

	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
)

// ConnType is the type of the connections returned by Dialers and Endpoints.
// Useful for knowing if it's tunneled or direct.
type ConnType int

const (
	// Proxyless
	ConnTypeDirect ConnType = iota
	// Proxy
	ConnTypeTunneled
	// Mixed
	ConnTypePartial
	ConnTypeBlocked
)

// ConnTypeSummary tracks how allowed traffic connects. Its zero value is blocked.
type ConnTypeSummary struct {
	hasTunneled bool
	hasDirect   bool
}

// Add includes the traffic allowed by t in the summary.
func (s *ConnTypeSummary) Add(t ConnType) {
	switch t {
	case ConnTypeDirect:
		s.hasDirect = true
	case ConnTypeTunneled:
		s.hasTunneled = true
	case ConnTypePartial:
		s.hasDirect, s.hasTunneled = true, true
	}
}

// ConnType reports the combined connection type.
func (s ConnTypeSummary) ConnType() ConnType {
	switch {
	case !s.hasTunneled && !s.hasDirect:
		return ConnTypeBlocked
	case !s.hasTunneled:
		return ConnTypeDirect
	case !s.hasDirect:
		return ConnTypeTunneled
	default:
		return ConnTypePartial
	}
}

// This is the format used for sending ConnType between go and typescript
// Keep this in sync with
// client/web/app/outline_server_repository/config.ts#ConnectionType
func (c ConnType) MarshalJSON() ([]byte, error) {
	var s string
	switch c {
	case ConnTypeDirect:
		s = "direct"
	case ConnTypeTunneled:
		s = "tunneled"
	case ConnTypePartial:
		s = "partial"
	case ConnTypeBlocked:
		s = "blocked"
	default:
		return nil, &json.UnsupportedValueError{
			Str: "invalid ConnType",
		}
	}
	return json.Marshal(s)
}

// ConnProviderConfig represents a dialer or endpoint that can create connections.
type ConnectionProviderInfo struct {
	// The type of the connections that are provided
	ConnType ConnType
	// The address of the first hop.
	FirstHop string
}

// PacketListener is a [transport.PacketListener] with embedded ConnectionProviderInfo.
type PacketListener struct {
	ConnectionProviderInfo
	transport.PacketListener
}

// PacketRelay is a [packetrelay.PacketRelay] with embedded ConnectionProviderInfo.
type PacketRelay struct {
	ConnectionProviderInfo
	packetrelay.PacketRelay
	NotifyNetworkChanged func()
	// An owning relay can bound a slow open and keep a child alive until the
	// whole application association expires. Other native relays open directly.
	openChild func(context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error)
}

func (r *PacketRelay) openRoute(ctx context.Context) (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
	if r.openChild != nil {
		return r.openChild(ctx)
	}
	return r.NewAssociation()
}

// DialFunc is a generic dialing function that can return any type of connction given a context and address.
type DialFunc[ConnType any] func(ctx context.Context, address string) (ConnType, error)

// Dialer has a generic Dial function and embedded ConnectionProviderInfo.
// Useful to represent and share logic between Stream and Packet Dialers.
type Dialer[ConnType any] struct {
	ConnectionProviderInfo
	Dial DialFunc[ConnType]
}

// ConnectFunc is a generic connect function that can return any type of connction given a context.
type ConnectFunc[ConnType any] func(ctx context.Context) (ConnType, error)

// Endpoint has a generic Connect function and embedded ConnectionProviderInfo.
// Useful to represent and share logic between Stream and Packet Endpoints.
type Endpoint[ConnType any] struct {
	ConnectionProviderInfo
	Connect ConnectFunc[ConnType]
}

// TransportPair provides a StreamDialer and PacketRelay, to use as the transport in a Tun2Socks VPN.
type TransportPair struct {
	StreamDialer *Dialer[transport.StreamConn]
	PacketRelay  *PacketRelay
}

var _ transport.StreamDialer = (*TransportPair)(nil)

func (t *TransportPair) DialStream(ctx context.Context, address string) (transport.StreamConn, error) {
	return t.StreamDialer.Dial(ctx, address)
}

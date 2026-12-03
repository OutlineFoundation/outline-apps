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

package windns

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/netip"

	"golang.getoutline.org/sdk/transport"
)

// WithDNS resolves hostnames at the point where a direct socket is opened.
// The upper transport still sees its original hostname (e.g. for WebSocket TLS).
func WithDNS(tcp transport.StreamDialer, udp transport.PacketDialer, lookup func(context.Context, string) ([]netip.Addr, error)) (transport.StreamDialer, transport.PacketDialer) {
	stream := &transport.HappyEyeballsStreamDialer{
		Dialer:  tcp,
		Resolve: transport.NewParallelHappyEyeballsResolveFunc(lookup),
	}
	packet := transport.FuncPacketDialer(func(ctx context.Context, address string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		if ip, err := netip.ParseAddr(host); err == nil {
			return udp.DialPacket(ctx, net.JoinHostPort(ip.Unmap().String(), port))
		}
		ips, err := lookup(ctx, host)
		if err != nil {
			return nil, err
		}
		var dialErr error
		for _, ip := range ips {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			conn, err := udp.DialPacket(ctx, net.JoinHostPort(ip.String(), port))
			if err == nil {
				return conn, nil
			}
			dialErr = errors.Join(dialErr, err)
		}
		if dialErr == nil {
			dialErr = fmt.Errorf("no IPv4 addresses for %q", host)
		}
		return nil, dialErr
	})
	return stream, packet
}

// Copyright 2025 The Outline Authors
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

package main

import (
	"context"
	"encoding/binary"
	"errors"
	"net"
	"net/netip"
	"syscall"

	"golang.getoutline.org/sdk/transport"
	"golang.org/x/sys/windows"
	"localhost/client/go/outline/electron/internal/windns"
)

// Define missing Windows constants in ws2ipdef.h
// - https://learn.microsoft.com/en-us/windows/win32/winsock/ipproto-ip-socket-options
const (
	IP_IFLIST     = 28 // value: 32bit DWORD (boolean)
	IP_ADD_IFLIST = 29 // value: 32bit DWORD (IF_INDEX in native byte order)
	IP_UNICAST_IF = 31 // value: 32bit DWORD (IF_INDEX in network byte order)
)

func newBaseDialersWithAdapter(nicIdx int) (transport.StreamDialer, transport.PacketDialer, transport.PacketListener, error) {
	if nicIdx <= 0 {
		return nil, nil, nil, errors.New("a positive gateway adapter index is required")
	}
	lookup := func(ctx context.Context, host string) ([]netip.Addr, error) {
		return windns.LookupIPv4(ctx, uint32(nicIdx), host)
	}
	tcp, udp := windns.WithDNS(newTCPDialerWithAdapter(nicIdx), newUDPDialerWithAdapter(nicIdx), lookup)
	udpListener := newUDPListenerWithAdapter(nicIdx)
	return tcp, udp, udpListener, nil
}

func newTCPDialerWithAdapter(nicIdx int) transport.StreamDialer {
	nicIdxBigEnd := toBigEndianInt(nicIdx)
	return &transport.TCPDialer{Dialer: net.Dialer{
		KeepAlive: -1,
		Control: func(network, address string, conn syscall.RawConn) error {
			if network != "tcp4" {
				return net.UnknownNetworkError(network)
			}
			var operr error
			err := conn.Control(func(fd uintptr) {
				// TODO(ipv6): set IPPROTO_IPV6 when IPv6 is enabled
				operr = windows.SetsockoptInt(windows.Handle(fd), syscall.IPPROTO_IP, IP_UNICAST_IF, nicIdxBigEnd)
			})
			return errors.Join(err, operr)
		},
	}}
}

func newUDPDialerWithAdapter(nicIdx int) transport.PacketDialer {
	dialer := net.Dialer{Control: udpAdapterControl(nicIdx)}
	return transport.FuncPacketDialer(func(ctx context.Context, address string) (net.Conn, error) {
		return dialer.DialContext(ctx, "udp4", address)
	})
}

func newUDPListenerWithAdapter(nicIdx int) transport.PacketListener {
	return &transport.UDPListener{ListenConfig: net.ListenConfig{Control: udpAdapterControl(nicIdx)}}
}

func udpAdapterControl(nicIdx int) func(network, address string, conn syscall.RawConn) error {
	nicIdxBigEnd := toBigEndianInt(nicIdx)
	return func(network, address string, conn syscall.RawConn) error {
		var operr1, operr2, operr3 error
		err := conn.Control(func(fd uintptr) {
			// TODO(ipv6): set IPPROTO_IPV6 when IPv6 is enabled
			operr1 = windows.SetsockoptInt(windows.Handle(fd), syscall.IPPROTO_IP, IP_IFLIST, 1)
			operr2 = windows.SetsockoptInt(windows.Handle(fd), syscall.IPPROTO_IP, IP_ADD_IFLIST, nicIdx)
			operr3 = windows.SetsockoptInt(windows.Handle(fd), syscall.IPPROTO_IP, IP_UNICAST_IF, nicIdxBigEnd)
		})
		return errors.Join(err, operr1, operr2, operr3)
	}
}

func toBigEndianInt(v int) int {
	bigEndianBytes := make([]byte, 4)
	binary.NativeEndian.PutUint32(bigEndianBytes, uint32(v))
	return int(binary.BigEndian.Uint32(bigEndianBytes))
}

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

package outline

import (
	"encoding/binary"
	"errors"
	"net"
	"strings"
	"sync/atomic"
	"syscall"

	"golang.org/x/sys/windows"
)

// Define missing Windows constants in ws2ipdef.h
// - https://learn.microsoft.com/en-us/windows/win32/winsock/ipproto-ip-socket-options
const (
	IP_IFLIST     = 28 // value: 32bit DWORD (boolean)
	IP_ADD_IFLIST = 29 // value: 32bit DWORD (IF_INDEX in native byte order)
	IP_UNICAST_IF = 31 // value: 32bit DWORD (IF_INDEX in network byte order)
)

// adapterControl binds every outbound socket to the gateway's adapter. UDP
// also restricts incoming datagrams to that interface.
func adapterControl(adapter *atomic.Uint32) func(string, string, syscall.RawConn) error {
	return func(network, _ string, conn syscall.RawConn) error {
		index := adapter.Load()
		if index == 0 {
			return net.ErrClosed
		}
		var optErr error
		err := conn.Control(func(fd uintptr) {
			// TODO(ipv6): set IPPROTO_IPV6 when IPv6 is enabled.
			set := func(opt, value int) error {
				return windows.SetsockoptInt(windows.Handle(fd), syscall.IPPROTO_IP, opt, value)
			}
			optErr = set(IP_UNICAST_IF, toBigEndianInt(int(index)))
			if strings.HasPrefix(network, "udp") {
				optErr = errors.Join(optErr, set(IP_IFLIST, 1), set(IP_ADD_IFLIST, int(index)))
			}
		})
		return errors.Join(err, optErr)
	}
}

func toBigEndianInt(v int) int {
	bigEndianBytes := make([]byte, 4)
	binary.NativeEndian.PutUint32(bigEndianBytes, uint32(v))
	return int(binary.BigEndian.Uint32(bigEndianBytes))
}

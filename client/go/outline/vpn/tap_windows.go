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

package vpn

import (
	"fmt"
	"io"
	"net"
	"net/netip"
	"slices"

	"github.com/Microsoft/go-winio"
	"golang.org/x/sys/windows"
)

// DefaultWindowsTAPConfig describes the adapter provisioned by the installer.
// Older EstablishVPN requests sent only the tunnel ID.
func DefaultWindowsTAPConfig() Config {
	return Config{
		InterfaceName:    "outline-tap0",
		IPAddress:        netip.MustParseAddr("10.0.85.2"),
		DNSLinkLocalAddr: netip.MustParseAddr("169.254.113.53"),
	}
}

// OpenWindowsTAP opens the adapter configured by add_tap_device.bat in the
// driver's IPv4 TUN mode. The driver handles the Ethernet headers and ARP for
// the next hop used by OutlineService's capture routes.
func OpenWindowsTAP(config *Config) (_ io.ReadWriteCloser, err error) {
	iface, err := net.InterfaceByName(config.InterfaceName)
	if err != nil {
		return nil, err
	}
	row := windows.MibIfRow2{InterfaceIndex: uint32(iface.Index)}
	if err := windows.GetIfEntry2Ex(0, &row); err != nil {
		return nil, err
	}
	path, err := windows.UTF16PtrFromString(`\\.\Global\` + row.InterfaceGuid.String() + ".tap")
	if err != nil {
		return nil, err
	}
	h, err := windows.CreateFile(path, windows.GENERIC_READ|windows.GENERIC_WRITE, windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OVERLAPPED|windows.FILE_ATTRIBUTE_SYSTEM, 0)
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			windows.CloseHandle(h)
		}
	}()
	// TAP-Windows tap-windows.h: TAP_WIN_IOCTL_CONFIG_TUN (10),
	// CONFIG_DHCP_MASQ (7), CONFIG_DHCP_SET_OPT (9), SET_MEDIA_STATUS (6).
	// Older installations may have switched from static addresses to DHCP.
	// OutlineService installs routes via the virtual peer, distinct from the local IP.
	localIP := config.IPAddress.AsSlice()
	peer := []byte{10, 0, 85, 1}
	for _, opt := range []struct {
		request uint32
		input   []byte
	}{
		{10, slices.Concat(localIP, peer, []byte{255, 255, 255, 255})},
		{7, slices.Concat(localIP, []byte{255, 255, 255, 0}, peer, []byte{0, 1, 81, 128})},
		{9, slices.Concat([]byte{6, 4}, config.DNSLinkLocalAddr.AsSlice())},
		{6, []byte{1, 0, 0, 0}},
	} {
		if err := tapControl(h, opt.request, opt.input); err != nil {
			return nil, fmt.Errorf("configure TAP (ioctl %d): %w", opt.request, err)
		}
	}
	// go-winio cancels and drains pending overlapped reads and writes on Close.
	return winio.NewOpenFile(h)
}

func tapControl(h windows.Handle, request uint32, input []byte) error {
	event, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		return err
	}
	defer windows.CloseHandle(event)
	ov := windows.Overlapped{HEvent: event}
	var n uint32
	var output [32]byte
	err = windows.DeviceIoControl(h, 34<<16|request<<2, &input[0], uint32(len(input)), &output[0], uint32(len(output)), &n, &ov)
	if err == windows.ERROR_IO_PENDING {
		err = windows.GetOverlappedResult(h, &ov, &n, true)
	}
	return err
}

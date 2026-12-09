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
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
	"unsafe"

	"github.com/stretchr/testify/require"
	"golang.org/x/net/dns/dnsmessage"
	"golang.org/x/sys/windows"
)

func TestWindowsDNSLayout(t *testing.T) {
	var r queryRequest
	if unsafe.Sizeof(uintptr(0)) == 4 {
		require.EqualValues(t, 40, unsafe.Sizeof(r))
		require.EqualValues(t, 16, unsafe.Offsetof(r.options))
		require.EqualValues(t, 28, unsafe.Offsetof(r.interfaceIndex))
		require.EqualValues(t, 24, unsafe.Sizeof(queryResult{}))
	} else {
		require.EqualValues(t, 64, unsafe.Sizeof(r))
		require.EqualValues(t, 24, unsafe.Offsetof(r.options))
		require.EqualValues(t, 40, unsafe.Offsetof(r.interfaceIndex))
		require.EqualValues(t, 32, unsafe.Sizeof(queryResult{}))
	}
}

func TestLookupRequiresInterface(t *testing.T) {
	_, err := LookupIPv4(t.Context(), 0, "test.invalid")
	require.Error(t, err)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err = LookupIPv4(ctx, 1, "test.invalid")
	require.ErrorIs(t, err, context.Canceled)
}

func TestIPv4Answers(t *testing.T) {
	local := netip.MustParseAddr("127.0.0.1")
	remote := netip.MustParseAddr("192.0.2.7")
	records := []windows.DNSRecord{
		{Dw: windows.DnsSectionAdditional, Type: windows.DNS_TYPE_A, Length: 4},
		{Dw: windows.DnsSectionQuestion, Type: windows.DNS_TYPE_A, Length: 4},
		{Dw: windows.DnsSectionAuthority, Type: windows.DNS_TYPE_A, Length: 4},
		{Dw: windows.DnsSectionAnswer, Type: windows.DNS_TYPE_A, Length: 4},
		{Dw: windows.DnsSectionAnswer, Type: windows.DNS_TYPE_AAAA, Length: 16},
	}
	copy(records[1].Data[:], local.AsSlice())
	copy(records[3].Data[:], remote.AsSlice())
	for i := 1; i < len(records); i++ {
		records[i-1].Next = &records[i]
	}
	require.Equal(t, []netip.Addr{local, remote}, ipv4Answers(&records[0]))
}

// The Windows smoke script configures a dedicated adapter with this DNS server.
// A successful answer for the fresh name must have come from our TCP listener.
func TestInterfaceDNSOverTCP(t *testing.T) {
	zone := os.Getenv("OUTLINE_TEST_DNS_ZONE")
	if zone == "" {
		t.Skip("requires the Windows DNS smoke fixture")
	}
	index, err := strconv.ParseUint(os.Getenv("OUTLINE_TEST_DNS_INDEX"), 10, 32)
	require.NoError(t, err)
	l, err := net.Listen("tcp4", net.JoinHostPort(os.Getenv("OUTLINE_TEST_DNS_IP"), "53"))
	require.NoError(t, err)
	defer l.Close()
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	addr := netip.MustParseAddr("192.0.2.42")
	// Control both answers. A hosted runner's own hostname is not guaranteed to have an A record.
	for _, tc := range []struct {
		host string
		ip   netip.Addr // An invalid address makes the fixture return NXDOMAIN.
	}{
		{"proxy." + zone + ".", addr},
		{"missing." + zone + ".", netip.Addr{}},
	} {
		served := make(chan error, 1)
		require.NoError(t, l.(*net.TCPListener).SetDeadline(time.Now().Add(5*time.Second)))
		go func() {
			conn, err := l.Accept()
			if err == nil {
				defer conn.Close()
				conn.SetDeadline(time.Now().Add(5 * time.Second))
				err = serveA(conn, tc.host, tc.ip)
			}
			served <- err
		}()
		ips, lookupErr := LookupIPv4(ctx, uint32(index), tc.host)
		require.NoError(t, <-served)
		if tc.ip.IsValid() {
			require.NoError(t, lookupErr)
			require.Equal(t, []netip.Addr{tc.ip}, ips)
		} else {
			require.ErrorIs(t, lookupErr, windows.DNS_ERROR_RCODE_NAME_ERROR)
		}
	}
	// Hold the next TCP query open and cancel after Windows has sent it.
	pendingCtx, stop := context.WithCancel(ctx)
	defer stop()
	canceled := make(chan error, 1)
	go func() {
		_, err := LookupIPv4(pendingCtx, uint32(index), "cancel."+zone+".")
		canceled <- err
	}()
	require.NoError(t, l.(*net.TCPListener).SetDeadline(time.Now().Add(10*time.Second)))
	conn, err := l.Accept()
	require.NoError(t, err)
	defer conn.Close()
	require.NoError(t, conn.SetReadDeadline(time.Now().Add(5*time.Second)))
	_, err = readDNS(conn)
	require.NoError(t, err)
	stop()
	select {
	case err := <-canceled:
		require.ErrorIs(t, err, context.Canceled)
	case <-time.After(5 * time.Second):
		t.Fatal("native DNS query did not complete after cancellation")
	}
}

func readDNS(conn net.Conn) (*dnsmessage.Message, error) {
	var size uint16
	if err := binary.Read(conn, binary.BigEndian, &size); err != nil {
		return nil, err
	}
	packet := make([]byte, size)
	if _, err := io.ReadFull(conn, packet); err != nil {
		return nil, err
	}
	var msg dnsmessage.Message
	if err := msg.Unpack(packet); err != nil {
		return nil, err
	}
	return &msg, nil
}

func serveA(conn net.Conn, host string, ip netip.Addr) error {
	msg, err := readDNS(conn)
	if err != nil {
		return err
	}
	if len(msg.Questions) != 1 || !strings.EqualFold(msg.Questions[0].Name.String(), host) || msg.Questions[0].Type != dnsmessage.TypeA {
		return fmt.Errorf("unexpected questions: %v", msg.Questions)
	}
	q := msg.Questions[0]
	msg.Header.Response = true
	msg.Header.RecursionAvailable = true
	if ip.IsValid() {
		msg.Answers = []dnsmessage.Resource{{
			Header: dnsmessage.ResourceHeader{Name: q.Name, Type: q.Type, Class: q.Class},
			Body:   &dnsmessage.AResource{A: ip.As4()},
		}}
	} else {
		msg.Header.RCode = dnsmessage.RCodeNameError
	}
	msg.Additionals = nil
	reply, err := msg.Pack()
	if err != nil {
		return err
	}
	if err := binary.Write(conn, binary.BigEndian, uint16(len(reply))); err != nil {
		return err
	}
	_, err = conn.Write(reply)
	return err
}

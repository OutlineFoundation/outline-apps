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

// Package windns resolves directly dialed Windows endpoints on their gateway adapter.
package windns

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"runtime"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// DNS_QUERY_REQUEST and DNS_QUERY_RESULT, version 1, from windns.h.
// ULONG64 QueryOptions is 8-byte aligned in the Windows ABI, including on 386.
type queryRequest struct {
	version        uint32
	name           *uint16
	recordType     uint16
	_              [6]byte
	options        uint64
	servers        uintptr
	interfaceIndex uint32
	callback       uintptr
	context        *queryResult
}

type queryResult struct {
	version  uint32
	status   uint32
	options  uint64
	records  *windows.DNSRecord
	reserved uintptr
}

var (
	pending        sync.Map // *queryResult -> completion channel. The OS receives only a pinned native-format pointer.
	dnsAPI         = windows.NewLazySystemDLL("dnsapi.dll")
	dnsQueryEx     = dnsAPI.NewProc("DnsQueryEx")
	dnsCancelQuery = dnsAPI.NewProc("DnsCancelQuery")
	queryComplete  = windows.NewCallback(func(key *queryResult, _ *queryResult) uintptr {
		done, _ := pending.Load(key)
		close(done.(chan struct{}))
		return 0
	})
)

// LookupIPv4 asks the Windows DNS Client for the A records on one uplink.
// Outline's WFP filter blocks UDP/53 off TAP. The DNS Client can use TCP on the
// uplink while retaining its configured DNS servers, hosts file and cache.
func LookupIPv4(ctx context.Context, interfaceIndex uint32, host string) ([]netip.Addr, error) {
	if interfaceIndex == 0 {
		return nil, errors.New("a gateway interface is required for endpoint DNS")
	}
	ips, err := queryIPv4(ctx, interfaceIndex, host)
	// Windows rejects an interface for names that a Name Resolution Policy Table
	// (NRPT) rule covers. Let the rule pick its DNS servers and their route.
	if errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
		return queryIPv4(ctx, 0, host)
	}
	return ips, err
}

// queryIPv4 runs one DnsQueryEx query. Interface 0 lets Windows choose.
func queryIPv4(ctx context.Context, interfaceIndex uint32, host string) ([]netip.Addr, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	name, err := windows.UTF16PtrFromString(host)
	if err != nil {
		return nil, err
	}

	const (
		useTCPOnly  = 0x2
		noNetBT     = 0x80
		noMulticast = 0x800
	)
	done := make(chan struct{})
	result := queryResult{version: 1}
	pending.Store(&result, done)
	defer pending.Delete(&result)
	request := queryRequest{
		version:        1,
		name:           name,
		recordType:     windows.DNS_TYPE_A,
		options:        useTCPOnly | noNetBT | noMulticast,
		interfaceIndex: interfaceIndex,
		callback:       queryComplete,
		context:        &result,
	}
	var cancel [32]byte // DNS_QUERY_CANCEL is opaque to callers.
	// dnsapi may retain these pointers until the completion callback.
	var pinned runtime.Pinner
	pinned.Pin(name)
	pinned.Pin(&request)
	pinned.Pin(&result)
	pinned.Pin(&cancel)
	defer pinned.Unpin()

	status, _, _ := dnsQueryEx.Call(uintptr(unsafe.Pointer(&request)), uintptr(unsafe.Pointer(&result)), uintptr(unsafe.Pointer(&cancel)))
	if syscall.Errno(status) == windows.DNS_REQUEST_PENDING {
		select {
		case <-done:
		case <-ctx.Done():
			dnsCancelQuery.Call(uintptr(unsafe.Pointer(&cancel)))
			<-done
		}
	}
	if status == 0 || syscall.Errno(status) == windows.DNS_REQUEST_PENDING {
		status = uintptr(result.status)
	}
	if result.records != nil {
		const dnsFreeRecordList = 1
		defer windows.DnsRecordListFree(result.records, dnsFreeRecordList)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	where := fmt.Sprintf("on interface %d", interfaceIndex)
	if interfaceIndex == 0 {
		where = "with the NRPT rule"
	}
	if status != 0 {
		return nil, fmt.Errorf("resolve %q %s: %w", host, where, syscall.Errno(status))
	}
	ips := ipv4Answers(result.records)
	if len(ips) == 0 {
		return nil, fmt.Errorf("resolve %q %s: %w", host, where, windows.DNS_INFO_NO_RECORDS)
	}
	return ips, nil
}

func ipv4Answers(records *windows.DNSRecord) []netip.Addr {
	var ips []netip.Addr
	for record := records; record != nil; record = record.Next {
		// Windows also returns local-machine answers in the question section.
		// https://github.com/golang/go/blob/go1.25.5/src/net/lookup_windows.go#L424
		const sectionMask = 3
		section := record.Dw & sectionMask
		if section != windows.DnsSectionAnswer && section != windows.DnsSectionQuestion {
			continue
		}
		if record.Type == windows.DNS_TYPE_A && record.Length == 4 {
			ips = append(ips, netip.AddrFrom4([4]byte(record.Data[:4])))
		}
	}
	return ips
}

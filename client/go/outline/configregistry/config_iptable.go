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

package configregistry

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"runtime"

	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/configyaml"
	"localhost/client/go/outline/iptable"
)

type ipTableRootConfig struct {
	Table    []ipTableEntryConfig  `yaml:"table"`
	Fallback configyaml.ConfigNode `yaml:"fallback,omitempty"`
}

type ipTableEntryConfig struct {
	IPs    []string              `yaml:"ips"`
	Dialer configyaml.ConfigNode `yaml:"dialer"`
}

type ipTablePacketListenerRootConfig struct {
	Table    []ipTablePacketListenerRouteConfig `yaml:"table"`
	Fallback configyaml.ConfigNode              `yaml:"fallback,omitempty"`
}

type ipTablePacketListenerRouteConfig struct {
	IPs      []string              `yaml:"ips"`
	Listener configyaml.ConfigNode `yaml:"listener"`
}

// parseIPTablePrefix parses an IP table item as a CIDR prefix or a single IP address.
func parseIPTablePrefix(itemName string, itemIndex int, ip string) (netip.Prefix, error) {
	parsedPrefix, errPrefix := netip.ParsePrefix(ip)
	if errPrefix == nil {
		return parsedPrefix, nil
	}
	addr, errAddr := netip.ParseAddr(ip)
	if errAddr != nil {
		return netip.Prefix{}, fmt.Errorf("iptable %s %d IP '%s' is not a valid IP address or CIDR prefix: failed to parse as prefix (%v) and failed to parse as address (%v)", itemName, itemIndex, ip, errPrefix, errAddr)
	}
	return netip.PrefixFrom(addr, addr.BitLen()), nil
}

func parseIPTableStreamDialer(
	ctx context.Context,
	configMap map[string]any,
	parseSD configyaml.ParseFunc[*Dialer[transport.StreamConn]],
) (*Dialer[transport.StreamConn], error) {
	var rootCfg ipTableRootConfig
	if err := configyaml.MapToAny(configMap, &rootCfg); err != nil {
		return nil, fmt.Errorf("failed to map iptable stream config: %w", err)
	}

	if len(rootCfg.Table) == 0 {
		return nil, errors.New("iptable config 'table' must not be empty for stream dialer")
	}

	var summary ConnTypeSummary
	dialerTable := iptable.NewIPTable[transport.StreamDialer]()
	for i, entryCfg := range rootCfg.Table {
		if entryCfg.Dialer == nil {
			return nil, fmt.Errorf("iptable entry %d has no dialer specified", i)
		}

		parsedSubDialer, err := parseSD(ctx, entryCfg.Dialer)
		if err != nil {
			return nil, fmt.Errorf("failed to parse nested stream dialer for table entry %d: %w", i, err)
		}

		ipsDialer := transport.FuncStreamDialer(parsedSubDialer.Dial)
		for _, ip := range entryCfg.IPs {
			prefix, err := parseIPTablePrefix("entry", i, ip)
			if err != nil {
				return nil, err
			}
			dialerTable.AddPrefix(prefix, ipsDialer)
			summary.Add(parsedSubDialer.ConnType)
		}
	}

	var fallbackDialer transport.StreamDialer
	if rootCfg.Fallback != nil {
		parsedFallbackDialer, err := parseSD(ctx, rootCfg.Fallback)
		if err != nil {
			return nil, fmt.Errorf("failed to parse nested stream dialer fallback: %w", err)
		}
		summary.Add(parsedFallbackDialer.ConnType)
		fallbackDialer = transport.FuncStreamDialer(parsedFallbackDialer.Dial)
	}

	dialer, err := iptable.NewStreamDialer(dialerTable, fallbackDialer)
	if err != nil {
		return nil, fmt.Errorf("failed to create IPTableStreamDialer: %w", err)
	}

	return &Dialer[transport.StreamConn]{
		Dial: dialer.DialStream,
		ConnectionProviderInfo: ConnectionProviderInfo{
			ConnType: summary.ConnType(),
		},
	}, nil
}

func NewIPTableStreamDialerSubParser(parseSD configyaml.ParseFunc[*Dialer[transport.StreamConn]]) func(ctx context.Context, input map[string]any) (*Dialer[transport.StreamConn], error) {
	return func(ctx context.Context, input map[string]any) (*Dialer[transport.StreamConn], error) {
		return parseIPTableStreamDialer(ctx, input, parseSD)
	}
}

func parseIPTablePacketListener(
	ctx context.Context,
	configMap map[string]any,
	parsePL configyaml.ParseFunc[*PacketListener],
) (*PacketListener, error) {
	// It's not supported on Windows because the Windows client needs a single first hop to start the VPN,
	// and an iptable has none (see https://github.com/OutlineFoundation/outline-apps/issues/2887).
	// Returning [errors.ErrUnsupported] lets configs use first-supported to fall back on Windows.
	if runtime.GOOS == "windows" {
		return nil, fmt.Errorf("iptable packet listener is not supported on %s: %w", runtime.GOOS, errors.ErrUnsupported)
	}

	var rootCfg ipTablePacketListenerRootConfig
	if err := configyaml.MapToAny(configMap, &rootCfg); err != nil {
		return nil, fmt.Errorf("failed to map iptable packet listener config: %w", err)
	}

	if len(rootCfg.Table) == 0 {
		return nil, errors.New("iptable config 'table' must not be empty for packet listener")
	}

	var summary ConnTypeSummary
	listenerTable := iptable.NewIPTable[transport.PacketListener]()
	for i, routeCfg := range rootCfg.Table {
		if routeCfg.Listener == nil {
			return nil, fmt.Errorf("iptable route %d has no listener specified", i)
		}

		parsedSubListener, err := parsePL(ctx, routeCfg.Listener)
		if err != nil {
			return nil, fmt.Errorf("failed to parse nested packet listener for table route %d: %w", i, err)
		}

		for _, ip := range routeCfg.IPs {
			prefix, err := parseIPTablePrefix("route", i, ip)
			if err != nil {
				return nil, err
			}
			// The *PacketListener pointer identifies the route's socket in iptable.PacketListener.
			listenerTable.AddPrefix(prefix, parsedSubListener)
			summary.Add(parsedSubListener.ConnType)
		}
	}

	var fallbackListener transport.PacketListener
	if rootCfg.Fallback != nil {
		parsedFallbackListener, err := parsePL(ctx, rootCfg.Fallback)
		if err != nil {
			return nil, fmt.Errorf("failed to parse nested packet listener fallback: %w", err)
		}
		summary.Add(parsedFallbackListener.ConnType)
		fallbackListener = parsedFallbackListener
	}

	listener, err := iptable.NewPacketListener(listenerTable, fallbackListener)
	if err != nil {
		return nil, fmt.Errorf("failed to create IPTablePacketListener: %w", err)
	}

	return &PacketListener{
		ConnectionProviderInfo: ConnectionProviderInfo{
			ConnType: summary.ConnType(),
		},
		PacketListener: listener,
	}, nil
}

func NewIPTablePacketListenerSubParser(parsePL configyaml.ParseFunc[*PacketListener]) func(ctx context.Context, input map[string]any) (*PacketListener, error) {
	return func(ctx context.Context, input map[string]any) (*PacketListener, error) {
		return parseIPTablePacketListener(ctx, input, parsePL)
	}
}

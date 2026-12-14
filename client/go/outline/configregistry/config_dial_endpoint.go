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
	"errors"
	"fmt"
	"net"
	"net/netip"
	"runtime"
	"strconv"
	"sync/atomic"
	"testing"

	"localhost/client/go/configyaml"
)

// DialEndpointConfig is the format for the Dial Endpoint config.
type DialEndpointConfig struct {
	Address string
	Dialer  any
}

func NewDialEndpointSubParser[ConnType any](parse configyaml.ParseFunc[*Dialer[ConnType]]) func(ctx context.Context, input map[string]any) (*Endpoint[ConnType], error) {
	return dialEndpointSubParser(parse, nil)
}

func dialEndpointSubParser[ConnType any](parse configyaml.ParseFunc[*Dialer[ConnType]], endpoints directEndpoints) func(context.Context, map[string]any) (*Endpoint[ConnType], error) {
	return func(ctx context.Context, input map[string]any) (*Endpoint[ConnType], error) {
		return parseDirectDialerEndpoint(ctx, input, parse, endpoints)
	}
}

func parseDirectDialerEndpoint[ConnType any](ctx context.Context, config any, newDialer configyaml.ParseFunc[*Dialer[ConnType]], endpoints directEndpoints) (*Endpoint[ConnType], error) {
	if config == nil {
		return nil, errors.New("endpoint config cannot be nil")
	}

	dialParams, err := parseEndpointConfig(config)
	if err != nil {
		return nil, err
	}

	dialer, err := newDialer(ctx, dialParams.Dialer)
	if err != nil {
		return nil, fmt.Errorf("failed to create sub-dialer: %w", err)
	}

	address := func() string { return dialParams.Address }
	if dialer.ConnType == ConnTypeDirect {
		address = endpoints.prepare(dialParams.Address)
	}

	endpoint := &Endpoint[ConnType]{
		Connect: func(ctx context.Context) (ConnType, error) {
			return dialer.Dial(ctx, address())
		},
		ConnectionProviderInfo: dialer.ConnectionProviderInfo,
	}
	if dialer.ConnType == ConnTypeDirect {
		endpoint.ConnectionProviderInfo.FirstHop = dialParams.Address
	}
	return endpoint, nil
}

// directEndpoints retains the configured first-hop names for a single parser.
// The routing owner serializes parsing and refresh. Dials can read the
// prepared addresses concurrently. A nil cache prepares each endpoint once.
type directEndpoints map[string]*atomic.Pointer[string]

func resolveEndpoint(address string) string {
	if ip, err := net.ResolveTCPAddr("tcp", address); err == nil {
		return ip.String()
	}
	// Let the dialer retry a name that was temporarily unresolvable.
	return address
}

func (e directEndpoints) prepare(address string) func() string {
	if _, err := netip.ParseAddrPort(address); err == nil {
		return func() string { return address }
	}
	if e == nil {
		// Prepare fixed desktop endpoints before VPN routing can capture DNS.
		if (runtime.GOOS == "linux" || runtime.GOOS == "windows") && !testing.Testing() {
			address = resolveEndpoint(address)
		}
		return func() string { return address }
	}
	value := e[address]
	if value == nil {
		value = new(atomic.Pointer[string])
		// A desktop session prepares these names when it activates its network.
		value.Store(&address)
		e[address] = value
	}
	return func() string { return *value.Load() }
}

// refresh resolves the direct endpoints on the new network before forwarding resumes.
func (e directEndpoints) refresh(resolve func(string) string) {
	for address, value := range e {
		resolved := resolve(address)
		value.Store(&resolved)
	}
}

func parseEndpointConfig(node configyaml.ConfigNode) (*DialEndpointConfig, error) {
	config, err := toDialEndpointConfig(node)
	if err != nil {
		return nil, err
	}
	host, portText, err := net.SplitHostPort(config.Address)
	if err != nil {
		return nil, fmt.Errorf("invalid address format: %w", err)
	}
	if host == "" {
		return nil, errors.New("host must not be empty")
	}
	if portText == "" {
		return nil, errors.New("port must not be empty")
	}
	port, err := strconv.ParseUint(portText, 10, 16)
	if err != nil {
		return nil, fmt.Errorf("invalid port number: %w", err)
	}
	if port == 0 {
		return nil, errors.New("port must not be zero")
	}
	return config, err
}

func toDialEndpointConfig(node configyaml.ConfigNode) (*DialEndpointConfig, error) {
	switch typed := node.(type) {
	case string:
		return &DialEndpointConfig{Address: typed}, nil

	case map[string]any:
		// TODO: Make it type-based
		var config DialEndpointConfig
		if err := configyaml.MapToAny(typed, &config); err != nil {
			return nil, err
		}
		return &config, nil

	default:
		return nil, fmt.Errorf("endpoint config of type %T is not supported", typed)
	}
}

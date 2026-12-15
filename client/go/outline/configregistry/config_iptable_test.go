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
	"runtime"
	"testing"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/configyaml"
)

func TestParseIPTableStreamDialer(t *testing.T) {
	ctx := context.Background()

	// Define a set of mock dialers for our tests to use.
	parseSE := func(ctx context.Context, config configyaml.ConfigNode) (*Dialer[transport.StreamConn], error) {
		if config == nil {
			return &Dialer[transport.StreamConn]{Dial: (&errorStreamDialer{name: "direct"}).DialStream, ConnectionProviderInfo: ConnectionProviderInfo{ConnType: ConnTypeDirect}}, nil
		}

		configMap, ok := config.(map[string]any)
		if !ok {
			return nil, errors.New("config is not a map[string]any")
		}

		name, ok := configMap["name"].(string)
		if !ok {
			return nil, errors.New("mock dialer config must have a 'name'")
		}

		var dialer transport.StreamDialer
		connType := ConnTypeTunneled
		switch name {
		case "dialerA":
			dialer = &errorStreamDialer{name: "dialerA"}
		case "dialerB":
			dialer = &errorStreamDialer{name: "dialerB"}
		case "default":
			dialer = &errorStreamDialer{name: "default"}
		case "direct":
			dialer = &errorStreamDialer{name: "direct"}
			connType = ConnTypeDirect
		case "block":
			dialer = &errorStreamDialer{name: "block"}
			connType = ConnTypeBlocked
		default:
			return nil, fmt.Errorf("no mock dialer found with name: %s", name)
		}
		return &Dialer[transport.StreamConn]{Dial: dialer.DialStream, ConnectionProviderInfo: ConnectionProviderInfo{ConnType: connType}}, nil
	}

	// Define test cases
	testCases := []struct {
		name             string
		configYAML       string
		expectErr        string
		checkDialer      func(*testing.T, *Dialer[transport.StreamConn])
		expectedConnType ConnType
	}{
		{
			name: "Happy Path - valid config",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24
    dialer: {name: dialerA}
  - ips:
      - 10.0.0.1
      - 10.0.0.5
    dialer: {name: dialerB}
  - ips:
      - 0.0.0.0/0
    dialer: {name: default}
`,
			checkDialer: func(t *testing.T, dialer *Dialer[transport.StreamConn]) {
				_, err := dialer.Dial(ctx, "192.168.1.100:1234")
				require.ErrorContains(t, err, "dialer 'dialerA' called for address '192.168.1.100:1234'")

				_, err = dialer.Dial(ctx, "10.0.0.1:5678")
				require.ErrorContains(t, err, "dialer 'dialerB' called for address '10.0.0.1:5678'")

				_, err = dialer.Dial(ctx, "10.0.0.5:53")
				require.ErrorContains(t, err, "dialer 'dialerB' called for address '10.0.0.5:53'")

				_, err = dialer.Dial(ctx, "8.8.8.8:53")
				require.ErrorContains(t, err, "dialer 'default' called for address '8.8.8.8:53'")
			},
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - no fallback dialer",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24
    dialer: {name: dialerA}
`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - direct sub-dialer",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24
    dialer: {name: direct}
  - ips:
      - 0.0.0.0/0
    dialer: {name: default}
`,
			expectedConnType: ConnTypePartial,
		},
		{
			name: "Happy Path - exhaustive IPv4",
			configYAML: `
table:
  - ips:
      - 0.0.0.0/1
    dialer: {name: dialerA}
  - ips:
      - 128.0.0.0/1
    dialer: {name: dialerB}
`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - exhaustive IPv6",
			configYAML: `
table:
  - ips: 
      - ::/1
    dialer: {name: dialerA}
  - ips: 
      - 8000::/1
    dialer: {name: dialerB}
`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - exhaustive IPv4 with direct",
			configYAML: `
table:
  - ips:
      - 0.0.0.0/1
    dialer: {name: direct}
  - ips:
      - 128.0.0.0/1
    dialer: {name: dialerB}
`,
			expectedConnType: ConnTypePartial,
		},
		{
			name: "Happy Path - with fallback",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24
    dialer: {name: dialerA}
fallback: {name: default}
`,
			checkDialer: func(t *testing.T, dialer *Dialer[transport.StreamConn]) {
				_, err := dialer.Dial(ctx, "192.168.1.100:1234")
				require.ErrorContains(t, err, "dialer 'dialerA' called for address '192.168.1.100:1234'")

				_, err = dialer.Dial(ctx, "8.8.8.8:53")
				require.ErrorContains(t, err, "dialer 'default' called for address '8.8.8.8:53'")
			},
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - with direct fallback",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24
    dialer: {name: dialerA}
fallback: {name: direct}
`,
			expectedConnType: ConnTypePartial,
		},
		{
			name: "Happy Path - all direct",
			configYAML: `
table:
  - ips: 
      - 192.168.1.0/24
    dialer: {name: direct}
fallback: {name: direct}
`,
			expectedConnType: ConnTypeDirect,
		},
		{
			name:       "Error - empty table",
			configYAML: `table: []`,
			expectErr:  "iptable config 'table' must not be empty for stream dialer",
		},
		{
			name: "Error - missing dialer",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24`,
			expectErr: "iptable entry 0 has no dialer specified",
		},
		{
			name: "Error - invalid IP",
			configYAML: `
table:
  - ips:
      - not-an-ip
    dialer: {name: dialerA}
fallback: null
`,
			expectErr: "is not a valid IP address or CIDR prefix",
		},
		{
			name: "Error - no fallback",
			configYAML: `
table:
  - ips: 
      - 192.168.1.0/24
    dialer: {name: direct}`,
			checkDialer: func(t *testing.T, dialer *Dialer[transport.StreamConn]) {
				_, err := dialer.Dial(ctx, "8.8.8.8:53")
				require.ErrorContains(t, err, "no dialer available for address 8.8.8.8:53")
			},
		},
		{
			name: "Happy Path - all blocked",
			configYAML: `
table:
  - ips:
      - 0.0.0.0/0
    dialer: {name: block}
`,
			expectedConnType: ConnTypeBlocked,
		},
		{
			name: "Happy Path - blocked and tunneled routes",
			configYAML: `
table:
  - ips:
      - 192.168.1.0/24
    dialer: {name: block}
  - ips:
      - 0.0.0.0/0
    dialer: {name: default}
`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - blocked route with direct fallback",
			configYAML: `
table:
  - ips: [192.168.1.0/24]
    dialer: {name: block}
fallback: {name: direct}
`,
			expectedConnType: ConnTypeDirect,
		},
		{
			name: "Happy Path - tunneled route with blocked fallback",
			configYAML: `
table:
  - ips: [192.168.1.0/24]
    dialer: {name: dialerA}
fallback: {name: block}
`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "Happy Path - empty IP list allows no traffic",
			configYAML: `
table:
  - ips: []
    dialer: {name: direct}
fallback: {name: block}
`,
			expectedConnType: ConnTypeBlocked,
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			node, err := configyaml.ParseConfigYAML(tc.configYAML)
			require.NoError(t, err)
			configMap, ok := node.(map[string]any)
			require.True(t, ok, "parsed yaml is not a map")

			dialer, err := parseIPTableStreamDialer(ctx, configMap, parseSE)

			if tc.expectErr != "" {
				require.Error(t, err)
				require.Contains(t, err.Error(), tc.expectErr)
			} else {
				require.NoError(t, err)
				require.NotNil(t, dialer)
				require.Equal(t, tc.expectedConnType, dialer.ConnType)
				if tc.checkDialer != nil {
					tc.checkDialer(t, dialer)
				}
			}
		})
	}

	t.Run("Error - sub-dialer parser fails", func(t *testing.T) {
		errorParser := func(ctx context.Context, configMap configyaml.ConfigNode) (*Dialer[transport.StreamConn], error) {
			return nil, errors.New("sub-parser failed")
		}

		config := map[string]any{
			"table": []any{
				map[string]any{"ips": []string{"192.168.1.0/24"}, "dialer": map[string]any{"name": "dialerA"}},
			},
		}

		_, err := parseIPTableStreamDialer(ctx, config, errorParser)
		require.Error(t, err)
		require.Contains(t, err.Error(), "failed to parse nested stream dialer")
		require.Contains(t, err.Error(), "sub-parser failed")
	})

	t.Run("Error - fallback parser fails", func(t *testing.T) {
		fallbackErrorParser := func(ctx context.Context, config configyaml.ConfigNode) (*Dialer[transport.StreamConn], error) {
			configMap := config.(map[string]any)

			// Fail only for dialerB in this mock
			if name, _ := configMap["name"].(string); name == "dialerB" {
				return nil, errors.New("fallback sub-parser failed")
			}

			return parseSE(ctx, config)
		}

		config := map[string]any{
			"table": []any{
				map[string]any{"ips": []string{"192.168.1.0/24"}, "dialer": map[string]any{"name": "dialerA"}},
			},
			"fallback": map[string]any{"name": "dialerB"},
		}

		_, err := parseIPTableStreamDialer(ctx, config, fallbackErrorParser)
		require.Error(t, err)
		require.Contains(t, err.Error(), "failed to parse nested stream dialer fallback")
		require.Contains(t, err.Error(), "fallback sub-parser failed")
	})
}

func TestParseIPTablePacketListener(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the iptable packet listener is not supported on Windows")
	}
	ctx := context.Background()

	parsePL := func(ctx context.Context, config configyaml.ConfigNode) (*PacketListener, error) {
		configMap, ok := config.(map[string]any)
		if !ok {
			return nil, errors.New("config is not a map[string]any")
		}
		name, _ := configMap["name"].(string)
		connType, ok := map[string]ConnType{
			"tunnel": ConnTypeTunneled,
			"direct": ConnTypeDirect,
			"block":  ConnTypeBlocked,
		}[name]
		if !ok {
			return nil, fmt.Errorf("no mock listener found with name: %s", name)
		}
		return &PacketListener{ConnectionProviderInfo{ConnType: connType}, &transport.UDPListener{}}, nil
	}

	testCases := []struct {
		name             string
		configYAML       string
		expectErr        string
		expectedConnType ConnType
	}{
		{
			name: "direct routes with tunneled fallback",
			configYAML: `
table:
  - ips: [157.240.0.0/16, 2a03:2880::/32, 31.13.24.1]
    listener: {name: direct}
fallback: {name: tunnel}`,
			expectedConnType: ConnTypePartial,
		},
		{
			name: "all tunneled",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    listener: {name: tunnel}`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "all direct",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    listener: {name: direct}
fallback: {name: direct}`,
			expectedConnType: ConnTypeDirect,
		},
		{
			name: "blocked routes with tunneled fallback",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    listener: {name: block}
fallback: {name: tunnel}`,
			expectedConnType: ConnTypeTunneled,
		},
		{
			name: "empty IP list allows no traffic",
			configYAML: `
table:
  - ips: []
    listener: {name: direct}
fallback: {name: block}`,
			expectedConnType: ConnTypeBlocked,
		},
		{
			name: "all blocked",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    listener: {name: block}
fallback: {name: block}`,
			expectedConnType: ConnTypeBlocked,
		},
		{
			name:       "empty table",
			configYAML: `fallback: {name: tunnel}`,
			expectErr:  "iptable config 'table' must not be empty for packet listener",
		},
		{
			name: "missing listener",
			configYAML: `
table:
  - ips: [10.0.0.0/8]`,
			expectErr: "iptable entry 0 has no listener specified",
		},
		{
			name: "dialer field is not accepted",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    dialer: {name: direct}`,
			expectErr: "failed to map iptable packet listener config",
		},
		{
			name: "invalid IP",
			configYAML: `
table:
  - ips: [not-an-ip]
    listener: {name: direct}`,
			expectErr: "iptable entry 0 IP 'not-an-ip' is not a valid IP address or CIDR prefix",
		},
		{
			name: "sub-listener fails",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    listener: {name: unknown}`,
			expectErr: "failed to parse nested packet listener for table entry 0",
		},
		{
			name: "fallback fails",
			configYAML: `
table:
  - ips: [10.0.0.0/8]
    listener: {name: direct}
fallback: {name: unknown}`,
			expectErr: "failed to parse nested packet listener fallback",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			node, err := configyaml.ParseConfigYAML(tc.configYAML)
			require.NoError(t, err)
			configMap, ok := node.(map[string]any)
			require.True(t, ok, "parsed yaml is not a map")

			listener, err := parseIPTablePacketListener(ctx, configMap, parsePL)
			if tc.expectErr != "" {
				require.ErrorContains(t, err, tc.expectErr)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.expectedConnType, listener.ConnType)
		})
	}
}

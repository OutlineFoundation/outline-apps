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
	"net/netip"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestOutlineDNSResolvers(t *testing.T) {
	// OpenDNS refuses queries originating from France, so its resolvers
	// must not be in the list: picking one breaks DNS for the whole
	// session when the server is hosted there.
	require.NotContains(t, outlineDNSResolvers, netip.MustParseAddrPort("208.67.222.222:53"))
	require.NotContains(t, outlineDNSResolvers, netip.MustParseAddrPort("208.67.220.220:53"))

	require.ElementsMatch(t, []netip.AddrPort{
		netip.MustParseAddrPort("1.1.1.1:53"), // Cloudflare
		netip.MustParseAddrPort("9.9.9.9:53"), // Quad9
	}, outlineDNSResolvers)
}

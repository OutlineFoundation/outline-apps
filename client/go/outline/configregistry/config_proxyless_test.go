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
	"net/netip"
	"testing"

	"github.com/stretchr/testify/require"
	"localhost/client/go/configyaml"
)

func TestParseProxyless(t *testing.T) {
	listener := &recordingPacketListener{}
	provider := NewDefaultTransportProvider(&errorStreamDialer{name: "uplink"}, nil, listener)

	node, err := configyaml.ParseConfigYAML(`$type: basic-access`)
	require.NoError(t, err)

	transportPair, err := provider.Parse(context.Background(), node)
	require.NoError(t, err)
	require.NotNil(t, transportPair)
	require.NotNil(t, transportPair.StreamDialer)
	require.NotNil(t, transportPair.PacketRelay)
	require.Equal(t, ConnTypeDirect, transportPair.StreamDialer.ConnType)
	require.Equal(t, ConnTypeDirect, transportPair.PacketRelay.ConnType)
	_, err = transportPair.DialStream(t.Context(), "proxy.example:443")
	require.ErrorContains(t, err, "dialer 'uplink' called for address 'proxy.example:443'")
	sender, _, err := transportPair.PacketRelay.NewAssociation()
	require.NoError(t, err)
	defer sender.Close()
	require.Error(t, sender.SendPacket([]byte("test"), netip.MustParseAddrPort("192.0.2.1:1234")))
	require.Equal(t, 1, listener.calls)
}

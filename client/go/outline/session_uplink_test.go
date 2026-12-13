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

//go:build windows || linux

package outline

import (
	"context"
	"errors"
	"net/netip"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"golang.getoutline.org/sdk/network/packetrelay"
	"golang.getoutline.org/sdk/transport"
	"localhost/client/go/outline/configregistry"
)

func TestUplinkHandoff(t *testing.T) {
	var uplink sessionUplink
	relay, err := packetrelay.NewPacketRelayFromPacketListener(&transport.UDPListener{}, time.Minute)
	require.NoError(t, err)
	use := func(dial configregistry.DialFunc[transport.StreamConn]) {
		client := &Client{
			sd: &configregistry.Dialer[transport.StreamConn]{Dial: dial},
			pr: &configregistry.PacketRelay{PacketRelay: relay},
		}
		require.NoError(t, client.StartSession())
		uplink.setClient(client)
	}
	started := make(chan struct{})
	use(func(ctx context.Context, _ string) (transport.StreamConn, error) {
		close(started)
		<-ctx.Done()
		return nil, ctx.Err()
	})
	dialErr := make(chan error, 1)
	go func() { _, err := uplink.DialStream(t.Context(), ""); dialErr <- err }()
	<-started
	sender, receiver, err := uplink.NewAssociation()
	require.NoError(t, err)
	received := make(chan struct{})
	go func() {
		receiver.ReceivePackets(nil)
		close(received)
	}()
	// Simulate a switch while an outbound dial and a UDP receiver are blocked.
	newDial := errors.New("called the new dialer")
	use(func(context.Context, string) (transport.StreamConn, error) { return nil, newDial })
	defer uplink.setClient(nil)
	select {
	case err := <-dialErr:
		require.ErrorIs(t, err, context.Canceled)
	case <-time.After(time.Second):
		t.Fatal("pending dial outlived its gateway")
	}
	select {
	case <-received:
	case <-time.After(time.Second):
		t.Fatal("UDP receiver outlived its gateway")
	}
	require.ErrorIs(t, sender.SendPacket(nil, netip.AddrPort{}), packetrelay.ErrClosed)
	sender.Close()
	_, err = uplink.DialStream(t.Context(), "")
	require.ErrorIs(t, err, newDial)
	fresh, _, err := uplink.NewAssociation()
	require.NoError(t, err)
	require.NoError(t, fresh.Close())
	uplink.setClient(nil)
	_, err = uplink.DialStream(t.Context(), "")
	require.Error(t, err)
	_, _, err = uplink.NewAssociation()
	require.Error(t, err)
}

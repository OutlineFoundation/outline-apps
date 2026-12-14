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

package outline

import (
	"context"
	"log/slog"
	"sync"

	"localhost/client/go/outline/vpn"
)

type vpnAPI struct {
	vpnStateListener
	client   *Client
	conn     *vpn.VPNConnection
	clientMu sync.Mutex
}

// Establish prepares the transport client, closes any previous connection, and
// starts forwarding through the new NetworkManager TUN device.
func (api *vpnAPI) Establish(configStr string) (err error) {
	conf, err := parseEstablishRequest(configStr, vpn.Config{})
	if err != nil {
		return err
	}
	api.clientMu.Lock()
	defer api.clientMu.Unlock()
	client, err := conf.startClient(fwMarkControl(conf.VPN.ProtectionMark))
	if err != nil {
		return err
	}
	if err := api.closeLocked(); err != nil {
		client.EndSession()
		return err
	}
	api.conn, err = vpn.NewConnection(&conf.VPN, api.notify)
	if err != nil {
		client.EndSession()
		return err
	}
	api.client = client
	if err = api.conn.Establish(context.Background(), client); err != nil {
		if cleanupErr := api.closeLocked(); cleanupErr != nil {
			slog.Warn("failed to close VPN after establish error", "err", cleanupErr)
		}
		return err
	}
	return nil
}

// Close releases the active connection and ends the transport client session.
func (api *vpnAPI) Close() error {
	api.clientMu.Lock()
	defer api.clientMu.Unlock()

	return api.closeLocked()
}

// closeLocked retains the connection if network cleanup needs another attempt.
// The caller holds clientMu.
func (api *vpnAPI) closeLocked() error {
	if api.client != nil {
		api.client.EndSession()
		api.client = nil
	}
	if api.conn != nil {
		if err := api.conn.Close(); err != nil {
			return err
		}
		api.conn = nil
	}
	return nil
}

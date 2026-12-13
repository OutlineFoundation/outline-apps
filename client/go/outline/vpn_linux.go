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
	"errors"
	"log/slog"
	"sync"

	"localhost/client/go/outline/configregistry"
	"localhost/client/go/outline/vpn"
)

type vpnAPI struct {
	vpnStateListener
	client   *Client
	conn     *vpn.VPNConnection
	clientMu sync.Mutex
}

// Establish establishes a VPN connection using the given configuration string.
// The configuration string should be a JSON object containing the VPN configuration
// and the transport configuration.
//
// The function returns a non-nil error if the connection fails.
func (api *vpnAPI) Establish(configStr string) (err error) {
	conf, err := parseEstablishRequest(configStr)
	if err != nil {
		return err
	}
	api.clientMu.Lock()
	defer api.clientMu.Unlock()
	clientConfig := ClientConfig{}
	tcp := newFWMarkProtectedTCPDialer(conf.VPN.ProtectionMark)
	udp := newFWMarkProtectedUDPDialer(conf.VPN.ProtectionMark)
	udpListener := newFWMarkProtectedUDPListener(conf.VPN.ProtectionMark)
	clientConfig.TransportParser = configregistry.NewDefaultTransportProvider(tcp, udp, udpListener)
	client, err := conf.startClient(&clientConfig)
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
	if err = api.conn.Establish(context.Background(), client, client); err != nil {
		if cleanupErr := api.closeLocked(); cleanupErr != nil {
			slog.Warn("failed to close VPN after establish error", "err", cleanupErr)
		}
		return err
	}
	return nil
}

// Close closes the currently active VPN connection.
func (api *vpnAPI) Close() error {
	api.clientMu.Lock()
	defer api.clientMu.Unlock()

	return api.closeLocked()
}

func (api *vpnAPI) closeLocked() error {
	var vpnErr error
	if api.conn != nil {
		vpnErr = api.conn.Close()
		if vpnErr == nil {
			api.conn = nil
		}
	}

	var sessionErr error
	if api.client != nil {
		sessionErr = api.client.EndSession()
		api.client = nil
	}

	return errors.Join(vpnErr, sessionErr)
}

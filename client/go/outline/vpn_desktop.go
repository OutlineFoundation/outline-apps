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

//go:build linux || windows

package outline

import (
	"encoding/json"
	"strconv"

	"localhost/client/go/outline/callback"
	perrs "localhost/client/go/outline/platerrors"
	"localhost/client/go/outline/vpn"
)

// establishVpnRequestJSON is sent by Electron main on both desktop platforms.
type establishVpnRequestJSON struct {
	IsAutoConnect bool       `json:"isAutoConnect"`
	Client        string     `json:"client"`
	VPN           vpn.Config `json:"vpn"`
}

func parseEstablishRequest(input string) (establishVpnRequestJSON, error) {
	var req establishVpnRequestJSON
	if err := json.Unmarshal([]byte(input), &req); err != nil {
		return req, perrs.PlatformError{Code: perrs.InvalidConfig, Message: "invalid VPN config format", Cause: perrs.ToPlatformError(err)}
	}
	return req, nil
}

func (req *establishVpnRequestJSON) startClient(cfg *ClientConfig) (*Client, error) {
	client, err := cfg.new(req.VPN.ID, req.Client)
	if err != nil {
		return nil, err
	}
	if err := client.StartSession(); err != nil {
		return nil, perrs.PlatformError{Code: perrs.SetupTrafficHandlerFailed, Message: "start backend client", Cause: perrs.ToPlatformError(err)}
	}
	return client, nil
}

func setVPNStateChangeListener(cbTokenStr string) error {
	cbToken, err := strconv.Atoi(cbTokenStr)
	if err != nil {
		return perrs.PlatformError{
			Code:    perrs.InternalError,
			Message: "invalid callback token",
			Cause:   perrs.ToPlatformError(err),
		}
	}
	vpn.SetStateChangeListener(callback.Token(cbToken))
	return nil
}

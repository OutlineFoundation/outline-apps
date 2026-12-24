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

	"golang.getoutline.org/sdk/network/packetrelay"
)

var errBlockedByConfig = errors.New("blocked by config")

func NewBlockDialerSubParser[ConnType any]() func(ctx context.Context, input map[string]any) (*Dialer[ConnType], error) {
	return func(ctx context.Context, input map[string]any) (*Dialer[ConnType], error) {
		return &Dialer[ConnType]{
			ConnectionProviderInfo: ConnectionProviderInfo{ConnType: ConnTypeBlocked},
			Dial: func(ctx context.Context, address string) (ConnType, error) {
				var zero ConnType
				return zero, errBlockedByConfig
			},
		}, nil
	}
}

func NewBlockPacketRelaySubParser() func(context.Context, map[string]any) (*PacketRelay, error) {
	return func(context.Context, map[string]any) (*PacketRelay, error) {
		return &PacketRelay{
			ConnectionProviderInfo: ConnectionProviderInfo{ConnType: ConnTypeBlocked},
			PacketRelay:            blockedRelay{},
		}, nil
	}
}

type blockedRelay struct{}

func (blockedRelay) NewAssociation() (packetrelay.PacketSender, packetrelay.PacketReceiver, error) {
	return nil, nil, errBlockedByConfig
}

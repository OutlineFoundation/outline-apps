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
	"fmt"
	"math/rand"

	"golang.getoutline.org/sdk/transport"
	"golang.getoutline.org/sdk/transport/tlsfrag"
	"localhost/client/go/configyaml"
)

const (
	MIN_SPLIT int = 6
	MAX_SPLIT int = 64
)

type BasicAccessConfig struct {
	// TODO: for now we do not parse any config, once DNS is implemented we will parse it.
}

// Random number in the range [MIN_SPLIT, MAX_SPLIT]
// splitLength includes 5 bytes of TLS header
func randomSplitLength() int {
	splitLength := MIN_SPLIT + rand.Intn(MAX_SPLIT+1-MIN_SPLIT)
	return splitLength
}

func NewProxylessTransportPairSubParser(directSD *Dialer[transport.StreamConn], directPL *PacketListener) func(context.Context, map[string]any) (*TransportPair, error) {
	return func(_ context.Context, configMap map[string]any) (*TransportPair, error) {
		var config BasicAccessConfig
		if err := configyaml.MapToAny(configMap, &config); err != nil {
			return nil, fmt.Errorf("invalid config format: %w", err)
		}
		sd, err := getDirectComponent(directSD, "stream dialer")
		if err != nil {
			return nil, err
		}
		pl, err := getDirectComponent(directPL, "packet listener")
		if err != nil {
			return nil, err
		}
		fragSD, err := tlsfrag.NewFixedLenStreamDialer(transport.FuncStreamDialer(sd.Dial), randomSplitLength())
		if err != nil {
			return nil, fmt.Errorf("failed to create StreamDialer: %w", err)
		}
		return wrapTransportPairWithOutlineDNS(&Dialer[transport.StreamConn]{sd.ConnectionProviderInfo, fragSD.DialStream}, pl)
	}
}

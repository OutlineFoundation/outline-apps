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
	"encoding/json"
	"fmt"
	"net"
	"testing"
)

func TestResetRoutingWithPendingStatus(t *testing.T) {
	client, server := net.Pipe()
	defer server.Close()
	p := openRoutingPipe(client)
	defer p.close()
	go func() {
		var req struct {
			Action     string
			Parameters map[string]string
		}
		if err := json.NewDecoder(server).Decode(&req); err != nil || req.Action != "resetRouting" || req.Parameters == nil {
			server.Close()
			return
		}
		fmt.Fprint(server, `{"action":"statusChanged","gatewayAdapterIndex":"2"}{"action":"reset`)
		fmt.Fprint(server, `Routing","statusCode":0}`)
	}()
	if err := p.reset(); err != nil {
		t.Fatal(err)
	}
}

func TestRoutingReplyFailure(t *testing.T) {
	for _, response := range []string{`{"action":"configureRouting","statusCode":1,"errorMessage":"no TAP"}`, `{"action":"resetRouting"}`, ""} {
		c, s := net.Pipe()
		p := openRoutingPipe(c)
		go func() { fmt.Fprint(s, response); s.Close() }()
		if _, err := p.await("configureRouting"); err == nil {
			t.Errorf("accepted %q", response)
		}
		p.close()
	}
}

func TestGatewayIndex(t *testing.T) {
	for _, reply := range []routingReply{
		{}, {GatewayAdapterIndex: "-1"}, {GatewayAdapterIndex: "0"}, {GatewayAdapterIndex: "invalid"},
		{GatewayAdapterIndex: "4294967296"}, {GatewayAdapterIndex: "12", ConnectionStatus: 2},
		{GatewayAdapterIndex: "12", StatusCode: 1},
	} {
		if got := reply.gatewayIndex(); got != 0 {
			t.Errorf("gatewayIndex(%+v) = %d, want offline", reply, got)
		}
	}
	if got := (routingReply{GatewayAdapterIndex: "12"}).gatewayIndex(); got != 12 {
		t.Errorf("gatewayIndex = %d, want 12", got)
	}
}

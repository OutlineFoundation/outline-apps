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
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"time"
)

// OutlineService uses one message-mode pipe write per JSON request. Replies
// and unsolicited statusChanged events share the same stream.
type routingReply struct {
	Action              string
	StatusCode          int
	ErrorMessage        string
	GatewayAdapterIndex string
	ConnectionStatus    int
}

// gatewayIndex returns zero when the service reports an outage or has no
// usable adapter. Windows interprets a zero socket binding as the default route.
func (r routingReply) gatewayIndex() uint32 {
	if r.ConnectionStatus != 0 || r.StatusCode != 0 {
		return 0
	}
	index, err := strconv.ParseUint(r.GatewayAdapterIndex, 10, 32)
	if err != nil {
		return 0
	}
	return uint32(index)
}

type routingPipe struct {
	conn    net.Conn
	replies chan routingReply
	closed  chan struct{}
	readErr error
}

func openRoutingPipe(conn net.Conn) *routingPipe {
	p := &routingPipe{conn: conn, replies: make(chan routingReply), closed: make(chan struct{})}
	go func() {
		defer close(p.replies)
		dec := json.NewDecoder(conn)
		for {
			var r routingReply
			if err := dec.Decode(&r); err != nil {
				p.readErr = err
				return
			}
			select {
			case p.replies <- r:
			case <-p.closed:
				return
			}
		}
	}()
	return p
}
func (p *routingPipe) close() { close(p.closed); p.conn.Close() }
func (p *routingPipe) request(action string, params map[string]string) error {
	data, err := json.Marshal(struct {
		Action     string            `json:"action"`
		Parameters map[string]string `json:"parameters"`
	}{action, params})
	if err != nil {
		return err
	}
	if err := p.conn.SetWriteDeadline(time.Now().Add(10 * time.Second)); err != nil {
		return err
	}
	_, err = p.conn.Write(data)
	return err
}
func (p *routingPipe) await(action string) (routingReply, error) {
	timer := time.NewTimer(30 * time.Second)
	defer timer.Stop()
	for {
		select {
		case r, ok := <-p.replies:
			if !ok {
				return r, errors.Join(io.ErrUnexpectedEOF, p.readErr)
			}
			if r.Action == "statusChanged" {
				continue
			}
			if r.Action != action || r.StatusCode != 0 {
				return r, fmt.Errorf("OutlineService %s: %s (code %d)", r.Action, r.ErrorMessage, r.StatusCode)
			}
			return r, nil
		case <-timer.C:
			return routingReply{}, fmt.Errorf("timed out waiting for OutlineService %s", action)
		}
	}
}
func (p *routingPipe) reset() error {
	if err := p.request("resetRouting", map[string]string{}); err != nil {
		return err
	}
	_, err := p.await("resetRouting")
	return err
}

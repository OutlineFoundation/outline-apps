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

package vpn

import (
	"io"
	"net"
	"testing"
	"time"
)

// Start two blocked reads, transfer data in both directions, and close
// concurrently with a device failure. The next session must be independent.
func TestForwarderReplacement(t *testing.T) {
	for range 100 {
		tap, system := net.Pipe()
		remote, proxy := net.Pipe()
		f := StartForwarding(tap, remote, tap.Close)
		for _, pair := range [][2]net.Conn{{system, proxy}, {proxy, system}} {
			go func() { pair[0].Write([]byte{42}) }()
			pair[1].SetReadDeadline(time.Now().Add(2 * time.Second))
			var b [1]byte
			if _, err := io.ReadFull(pair[1], b[:]); err != nil || b[0] != 42 {
				t.Fatalf("read %v: %v", b, err)
			}
		}
		go system.Close()
		stopped := make(chan error, 1)
		go func() { stopped <- f.Close() }()
		select {
		case err := <-stopped:
			if err != nil {
				t.Fatal(err)
			}
		case <-time.After(2 * time.Second):
			t.Fatal("workers still running after Close")
		}
		<-f.Done()
		proxy.Close()
	}
}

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

package vpn

import (
	"errors"
	"io"
	"log/slog"
	"sync"
)

// Forwarder owns the two packet copy loops for one desktop VPN connection.
type Forwarder struct {
	closeDevices func() error
	done         chan struct{}
}

// StartForwarding transfers ownership of the devices. closeLocal releases the
// platform connection, including the local device and any routes it owns.
func StartForwarding(local, remote io.ReadWriteCloser, closeLocal func() error) *Forwarder {
	f := &Forwarder{done: make(chan struct{})}
	f.closeDevices = sync.OnceValue(func() error { return errors.Join(closeLocal(), remote.Close()) })
	var workers sync.WaitGroup
	relay := func(dst io.Writer, src io.Reader) {
		if _, err := io.Copy(dst, src); err != nil {
			slog.Debug("packet relay ended", "err", err)
		}
		f.closeDevices()
	}
	workers.Go(func() { relay(remote, local) })
	workers.Go(func() { relay(local, remote) })
	go func() { workers.Wait(); close(f.done) }()
	return f
}

// Done closes when both packet-copy workers have exited.
func (f *Forwarder) Done() <-chan struct{} { return f.done }

// Close interrupts I/O and joins both workers before lwIP is reused.
func (f *Forwarder) Close() error {
	err := f.closeDevices()
	<-f.done
	return err
}

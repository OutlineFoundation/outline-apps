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

//go:build unix

package tun2socks

import (
	"errors"
	"syscall"
)

// stderrWriter writes log output to file descriptor 2 without going through os.Stderr.
//
// When the Go runtime gets EPIPE writing to os.Stdout or os.Stderr, it raises SIGPIPE
// (see os.epipecheck and runtime.sigpipe). In a gomobile library the host app owns the
// signal disposition, so the default action applies and the whole app is killed. That
// happens when the iOS/Android app's stderr pipe is closed, for example when the app is
// backgrounded. Writing to the descriptor with syscall.Write returns EPIPE as an ordinary
// error without raising the signal, so we can drop the log line instead of crashing.
type stderrWriter struct {
	fd int
}

func (w stderrWriter) Write(p []byte) (int, error) {
	written := 0
	for written < len(p) {
		n, err := syscall.Write(w.fd, p[written:])
		if n > 0 {
			written += n
		}
		if err != nil {
			if errors.Is(err, syscall.EINTR) {
				continue
			}
			if errors.Is(err, syscall.EPIPE) {
				// The reader of stderr is gone; there is nowhere to send the log.
				// Report success so the logger keeps working once a reader is back.
				return len(p), nil
			}
			return written, err
		}
		if n == 0 {
			break
		}
	}
	return written, nil
}

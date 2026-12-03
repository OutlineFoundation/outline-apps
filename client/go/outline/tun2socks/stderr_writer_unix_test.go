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
	"io"
	"os"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestStderrWriter_Writes(t *testing.T) {
	r, w, err := os.Pipe()
	require.NoError(t, err)
	defer r.Close()

	sw := stderrWriter{fd: int(w.Fd())}
	n, err := sw.Write([]byte("hello"))
	require.NoError(t, err)
	require.Equal(t, 5, n)
	w.Close()

	got, err := io.ReadAll(r)
	require.NoError(t, err)
	require.Equal(t, "hello", string(got))
}

func TestStderrWriter_BrokenPipeIsDropped(t *testing.T) {
	r, w, err := os.Pipe()
	require.NoError(t, err)
	defer w.Close()
	// Close the read end so writes fail with EPIPE.
	require.NoError(t, r.Close())

	sw := stderrWriter{fd: int(w.Fd())}
	n, err := sw.Write([]byte("dropped"))
	require.NoError(t, err)
	require.Equal(t, len("dropped"), n)
}

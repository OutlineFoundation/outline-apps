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

package main

import (
	"errors"
	"strings"
	"testing"
	"testing/iotest"

	"github.com/stretchr/testify/require"
)

func TestReadClientConfig_FromFlag(t *testing.T) {
	config, err := readClientConfig(`{"transport":"ss://example"}`, iotest.ErrReader(errors.New("stdin must not be read")))
	require.NoError(t, err)
	require.Equal(t, `{"transport":"ss://example"}`, config)
}

func TestReadClientConfig_FromStdin(t *testing.T) {
	// Larger than the 32,767-character Windows command-line limit.
	want := `{"transport":"` + strings.Repeat("x", 64*1024) + `"}`
	config, err := readClientConfig("-", strings.NewReader(want))
	require.NoError(t, err)
	require.Equal(t, want, config)
}

func TestReadClientConfig_StdinError(t *testing.T) {
	readErr := errors.New("read failed")
	_, err := readClientConfig("-", iotest.ErrReader(readErr))
	require.ErrorIs(t, err, readErr)
}

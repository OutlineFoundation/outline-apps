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

import "io"

// stdinClientConfig is the -client value that makes the app read the config from standard input.
// Large configs don't fit on the command line, which Windows limits to 32,767 characters.
const stdinClientConfig = "-"

// readClientConfig returns the client config given in the -client flag, reading it from stdin
// when the flag is [stdinClientConfig].
func readClientConfig(flagValue string, stdin io.Reader) (string, error) {
	if flagValue != stdinClientConfig {
		return flagValue, nil
	}
	config, err := io.ReadAll(stdin)
	if err != nil {
		return "", err
	}
	return string(config), nil
}

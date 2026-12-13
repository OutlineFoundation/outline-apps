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

package outline

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

type recordingVPN struct {
	calls []string
}

func (v *recordingVPN) Establish(input string) error {
	v.calls = append(v.calls, "establish "+input)
	return errors.New("test establish error")
}

func (v *recordingVPN) Close() error {
	v.calls = append(v.calls, "close")
	return nil
}

func (v *recordingVPN) setStateChangeListener(token string) error {
	v.calls = append(v.calls, "listen "+token)
	return nil
}

func (v *recordingVPN) SetSuspended(suspended bool) {
	if suspended {
		v.calls = append(v.calls, "suspend")
	} else {
		v.calls = append(v.calls, "resume")
	}
}

func TestVPNMethodsUseInjectedController(t *testing.T) {
	first, second := new(recordingVPN), new(recordingVPN)
	a, b := &nativeBindings{vpn: first}, &nativeBindings{vpn: second}
	require.Nil(t, a.invokeMethod(MethodSetVPNStateChangeListener, "3").Error)
	require.NotNil(t, a.invokeMethod(MethodEstablishVPN, "config").Error)
	require.Nil(t, b.invokeMethod("SuspendWindowsVPN", "").Error)
	require.Nil(t, b.invokeMethod("ResumeWindowsVPN", "").Error)
	require.Nil(t, a.invokeMethod(MethodCloseVPN, "").Error)
	require.Equal(t, []string{"listen 3", "establish config", "close"}, first.calls)
	require.Equal(t, []string{"suspend", "resume"}, second.calls)
}

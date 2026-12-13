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

package outline

import (
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path"
	"runtime"

	"localhost/client/go/outline/callback"
	"localhost/client/go/outline/platerrors"
)

// API name constants. Keep sorted by name.
const (
	// CloseVPN closes an existing VPN connection and restores network traffic to the default
	// network interface.
	//  - Input: null
	//  - Output: null
	MethodCloseVPN = "CloseVPN"

	// EraseServiceStorage erases all file storage for the given service.
	//  - Input: the key ID of the service
	//  - Output: null
	MethodEraseServiceStorage = "EraseServiceStorage"

	// EstablishVPN initiates a VPN connection and directs all network traffic through Outline.
	//
	//  - Input: a JSON string of vpn.configJSON.
	//  - Output: a JSON string of vpn.connectionJSON.
	MethodEstablishVPN = "EstablishVPN"

	// FetchResource fetches a resource located at a given URL.
	//  - Input: the URL string of the resource to fetch
	//  - Output: the content in raw string of the fetched resource
	MethodFetchResource = "FetchResource"

	// Parses the TunnelConfig and extracts the first hop or provider error as needed.
	//  - Input: the tunnel config text
	//  - Output: the TunnelConfigJson that Typescript needs
	MethodParseTunnelConfig = "ParseTunnelConfig"

	// SetVPNStateChangeListener sets a callback to be invoked when the VPN state changes.
	//
	// We recommend the caller to set this listener at app startup to catch all VPN state changes.
	// Users might start the VPN from system settings, bypassing the app;
	// so setting the listener when connecting within the app might miss some events.
	//
	//  - Input: A callback token string.
	//  - Output: null
	MethodSetVPNStateChangeListener = "SetVPNStateChangeListener"
)

// InvokeMethodResult represents the result of an InvokeMethod call.
//
// We use a struct instead of a tuple to preserve a strongly typed error that gobind recognizes.
type InvokeMethodResult struct {
	Value string
	Error *platerrors.PlatformError
}

// The native entrypoints share one VPN for the lifetime of the process.
// Construct its dependencies here so sessions and method handlers never have
// to look up the current controller or callback registry.
var native = newNativeBindings()

type vpnController interface {
	Establish(string) error
	Close() error
	SetSuspended(bool)
	setStateChangeListener(string) error
}

type nativeBindings struct {
	vpn       vpnController
	callbacks *callback.Manager
	config    GoBackendConfig
}

func newNativeBindings() *nativeBindings {
	callbacks := callback.NewManager()
	return &nativeBindings{vpn: newVPNAPI(callbacks), callbacks: callbacks}
}

// InvokeMethod calls a method by name through the native binding.
func InvokeMethod(method string, input string) *InvokeMethodResult {
	return native.invokeMethod(method, input)
}

func (b *nativeBindings) invokeMethod(method, input string) *InvokeMethodResult {
	switch method {
	case "SuspendWindowsVPN", "ResumeWindowsVPN":
		b.vpn.SetSuspended(method == "SuspendWindowsVPN")
		return &InvokeMethodResult{}
	case MethodCloseVPN:
		err := b.vpn.Close()
		return &InvokeMethodResult{
			Error: platerrors.ToPlatformError(err),
		}

	case MethodEraseServiceStorage:
		err := handleEraseServiceStorage(input, b.config.DataDir)
		return &InvokeMethodResult{
			Error: platerrors.ToPlatformError(err),
		}

	case MethodEstablishVPN:
		err := b.vpn.Establish(input)
		return &InvokeMethodResult{
			Error: platerrors.ToPlatformError(err),
		}

	case MethodFetchResource:
		url := input
		content, err := fetchResource(url)
		return &InvokeMethodResult{
			Value: content,
			Error: platerrors.ToPlatformError(err),
		}

	case MethodParseTunnelConfig:
		return parseTunnelConfig(input, b.config.DataDir)

	case MethodSetVPNStateChangeListener:
		err := b.vpn.setStateChangeListener(input)
		return &InvokeMethodResult{
			Error: platerrors.ToPlatformError(err),
		}

	default:
		return &InvokeMethodResult{Error: &platerrors.PlatformError{
			Code:    platerrors.InternalError,
			Message: fmt.Sprintf("unsupported Go method: %s", method),
		}}
	}
}

func handleEraseServiceStorage(keyID, dataDir string) error {
	// TODO(fortuna): Deduplicate service storage logic.
	if dataDir == "" {
		// Note that GOOS=ios includes maccatalyst.
		if runtime.GOOS == "android" || runtime.GOOS == "ios" {
			return errors.New("application data directory not set in the Go backend")
		}
		userDir, err := os.UserConfigDir()
		if err != nil {
			return fmt.Errorf("failed to get user config dir: %w", err)
		} else {
			dataDir = path.Join(userDir, "org.getoutline.client")
		}
	}
	serviceDir := path.Join(dataDir, "services", keyID)
	slog.Debug("Removing service storage", "dir", serviceDir)
	return os.RemoveAll(serviceDir)
}

type GoBackendConfig struct {
	DataDir string
}

func GetBackendConfig() *GoBackendConfig {
	return &native.config
}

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
	"bufio"
	"context"
	"net"
	"os/exec"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	gonm "github.com/Wifx/gonetworkmanager/v2"
	"github.com/godbus/dbus/v5"
	"github.com/stretchr/testify/require"
	"golang.org/x/sys/unix"
)

func TestConfigureIPv6Props(t *testing.T) {
	tunAddr := net.ParseIP("fd00::1")
	opts := &nmConnectionOptions{
		TUNAddr6:        tunAddr,
		FWMark:          0x711e,
		RoutingTable:    7113,
		RoutingPriority: 0x711e,
	}
	props := make(map[string]map[string]interface{})

	configureIPv6Props(props, opts)

	require.Equal(t, map[string]interface{}{
		"method":   "manual",
		"may-fail": false,
		"address-data": []map[string]interface{}{{
			"address": tunAddr.String(),
			"prefix":  uint32(128),
		}},
		"route-data": []map[string]interface{}{{
			"dest":   "::",
			"prefix": uint32(0),
			"table":  uint32(7113),
		}},
		"routing-rules": []map[string]interface{}{{
			"family":   unix.AF_INET6,
			"priority": uint32(0x711e),
			"fwmark":   uint32(0x711e),
			"fwmask":   uint32(0xFFFFFFFF),
			"invert":   true,
			"table":    uint32(7113),
		}},
		"dns-priority": -99,
		"dns-search":   []string{"~."},
	}, props["ipv6"])
}

// These tests exercise subscriptions and cancellation through a private D-Bus.
const activeConnectionPath = dbus.ObjectPath("/org/freedesktop/NetworkManager/ActiveConnection/1")

type activationPathStub struct{ gonm.ActiveConnection }

func (activationPathStub) GetPath() dbus.ObjectPath { return activeConnectionPath }

type activationProperties struct {
	getState func() gonm.NmActiveConnectionState
}

func (p activationProperties) Get(iface, name string) (dbus.Variant, *dbus.Error) {
	if iface != gonm.ActiveConnectionInterface || name != "State" {
		return dbus.Variant{}, dbus.NewError("org.freedesktop.DBus.Error.InvalidArgs", nil)
	}
	return dbus.MakeVariant(uint32(p.getState())), nil
}

func activationBus(t *testing.T, getState func() gonm.NmActiveConnectionState) (*dbus.Conn, func()) {
	t.Helper()
	if _, err := exec.LookPath("dbus-daemon"); err != nil {
		t.Skip("requires dbus-daemon")
	}
	daemon := exec.Command("dbus-daemon", "--session", "--nofork", "--print-address=1")
	output, err := daemon.StdoutPipe()
	require.NoError(t, err)
	require.NoError(t, daemon.Start())
	t.Cleanup(func() {
		_ = daemon.Process.Kill()
		_ = daemon.Wait()
	})
	address, err := bufio.NewReader(output).ReadString('\n')
	require.NoError(t, err)
	address = strings.TrimSpace(address)
	t.Setenv("DBUS_SYSTEM_BUS_ADDRESS", address)
	bus, err := dbus.Connect(address)
	require.NoError(t, err)
	t.Cleanup(func() { _ = bus.Close() })
	reply, err := bus.RequestName(gonm.NetworkManagerInterface, dbus.NameFlagDoNotQueue)
	require.NoError(t, err)
	require.Equal(t, dbus.RequestNameReplyPrimaryOwner, reply)
	require.NoError(t, bus.Export(activationProperties{getState}, activeConnectionPath, "org.freedesktop.DBus.Properties"))
	return bus, func() { _ = daemon.Process.Kill() }
}

func connectionNames(t *testing.T, bus *dbus.Conn) []string {
	t.Helper()
	var names []string
	require.NoError(t, bus.BusObject().Call("org.freedesktop.DBus.ListNames", 0).Store(&names))
	return names
}

func TestWaitForNMActivation(t *testing.T) {
	for _, state := range []gonm.NmActiveConnectionState{
		gonm.NmActiveConnectionStateActivated,
		gonm.NmActiveConnectionStateDeactivating,
		gonm.NmActiveConnectionStateDeactivated,
	} {
		t.Run(state.String(), func(t *testing.T) {
			bus, _ := activationBus(t, func() gonm.NmActiveConnectionState { return state })
			before := connectionNames(t, bus)
			ctx, cancel := context.WithTimeout(context.Background(), time.Second)
			defer cancel()
			err := waitForNMActivation(ctx, activationPathStub{})
			if state == gonm.NmActiveConnectionStateActivated {
				require.NoError(t, err)
			} else {
				require.ErrorContains(t, err, "failed to activate")
			}
			// Closing the private connection also removes its bus-side match rule.
			require.Eventually(t, func() bool {
				return len(connectionNames(t, bus)) == len(before)
			}, time.Second, time.Millisecond)
		})
	}
}

func TestWaitForNMActivationSignal(t *testing.T) {
	var state atomic.Uint32
	state.Store(uint32(gonm.NmActiveConnectionStateActivating))
	reads := make(chan struct{}, 4)
	bus, _ := activationBus(t, func() gonm.NmActiveConnectionState {
		reads <- struct{}{}
		return gonm.NmActiveConnectionState(state.Load())
	})
	before := connectionNames(t, bus)
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	result := make(chan error, 1)
	go func() { result <- waitForNMActivation(ctx, activationPathStub{}) }()
	select {
	case <-reads:
	case <-ctx.Done():
		t.Fatal("did not read the initial state")
	}
	// A queued signal is only a wake-up; the property remains authoritative.
	require.NoError(t, bus.Emit(activeConnectionPath, gonm.ActiveConnectionInterface+".StateChanged", uint32(gonm.NmActiveConnectionStateActivated), uint32(0)))
	select {
	case <-reads:
	case err := <-result:
		t.Fatalf("trusted stale signal: %v", err)
	case <-ctx.Done():
		t.Fatal("did not re-read the state")
	}
	state.Store(uint32(gonm.NmActiveConnectionStateActivated))
	require.NoError(t, bus.Emit(activeConnectionPath, gonm.ActiveConnectionInterface+".StateChanged", state.Load(), uint32(0)))
	require.NoError(t, <-result)
	require.Eventually(t, func() bool {
		return len(connectionNames(t, bus)) == len(before)
	}, time.Second, time.Millisecond)
}

func TestWaitForNMActivationInterrupted(t *testing.T) {
	for _, stop := range []string{"cancel", "timeout", "disconnect"} {
		t.Run(stop, func(t *testing.T) {
			entered := make(chan struct{}, 1)
			release := make(chan struct{})
			defer close(release)
			bus, stopBus := activationBus(t, func() gonm.NmActiveConnectionState {
				entered <- struct{}{}
				<-release
				return gonm.NmActiveConnectionStateActivating
			})
			before := connectionNames(t, bus)
			ctx, cancel := context.WithTimeout(context.Background(), time.Second)
			defer cancel()
			result := make(chan error, 1)
			go func() { result <- waitForNMActivation(ctx, activationPathStub{}) }()
			select {
			case <-entered:
			case <-time.After(time.Second):
				t.Fatal("did not start the state read")
			}
			switch stop {
			case "cancel":
				cancel()
			case "disconnect":
				stopBus()
			}
			select {
			case err := <-result:
				require.Error(t, err)
				if stop == "cancel" {
					require.ErrorIs(t, err, context.Canceled)
				}
				if stop == "timeout" {
					require.ErrorIs(t, err, context.DeadlineExceeded)
				}
			case <-time.After(2 * time.Second):
				t.Fatal("state read did not stop")
			}
			if stop != "disconnect" {
				require.Eventually(t, func() bool {
					return len(connectionNames(t, bus)) == len(before)
				}, time.Second, time.Millisecond)
			}
		})
	}
}

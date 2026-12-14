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
	"os"
	"runtime"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Run against the installed driver in a dedicated process. This keeps the
// handle count independent of Electron, the CLR and network health probes.
func TestInstalledTAP(t *testing.T) {
	if os.Getenv("OUTLINE_TEST_TAP") != "1" {
		t.Skip("requires the installed outline-tap0 test adapter")
	}
	previous := runtime.GOMAXPROCS(1)
	defer runtime.GOMAXPROCS(previous)
	query := windows.NewLazySystemDLL("kernel32.dll").NewProc("GetProcessHandleCount")
	handleCount := func() uint32 {
		t.Helper()
		var count uint32
		ok, _, err := query.Call(uintptr(windows.CurrentProcess()), uintptr(unsafe.Pointer(&count)))
		if ok == 0 {
			t.Fatal(err)
		}
		return count
	}
	config := DefaultWindowsTAPConfig()
	var baseline uint32
	for cycle := 1; cycle <= 225; cycle++ {
		dev, err := OpenWindowsTAP(&config)
		if err != nil {
			t.Fatal(err)
		}
		started := make(chan struct{})
		done := make(chan error, 1)
		go func() {
			var buf [2048]byte
			close(started)
			for {
				if _, err := dev.Read(buf[:]); err != nil {
					done <- err
					return
				}
			}
		}()
		<-started
		select {
		case err := <-done:
			dev.Close()
			t.Fatalf("read stopped before close: %v", err)
		case <-time.After(5 * time.Millisecond):
		}
		if err := dev.Close(); err != nil {
			t.Fatal(err)
		}
		select {
		case <-done:
		case <-time.After(2 * time.Second):
			t.Fatal("closing TAP did not interrupt the reader")
		}
		if cycle == 25 || cycle == 125 || cycle == 225 {
			runtime.GC()
			count := handleCount()
			t.Logf("after %d TAP closes with a pending read: %d handles", cycle, count)
			if cycle == 25 {
				baseline = count
			} else if count > baseline+8 {
				t.Fatalf("TAP process handles grew from %d to %d", baseline, count)
			}
		}
	}
}

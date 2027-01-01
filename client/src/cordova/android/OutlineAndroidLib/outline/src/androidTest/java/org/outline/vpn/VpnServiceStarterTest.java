// Copyright 2027 The Outline Authors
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

package org.outline.vpn;

import static org.junit.Assert.*;

import android.content.ComponentName;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;

import androidx.test.core.app.ApplicationProvider;

import org.junit.Before;
import org.junit.Test;

public class VpnServiceStarterTest {

    /** Records the service start instead of performing it. */
    private static class RecordingContext extends ContextWrapper {
        Intent startedService;

        RecordingContext(Context base) {
            super(base);
        }

        @Override
        public ComponentName startForegroundService(Intent service) {
            startedService = service;
            return service.getComponent();
        }
    }

    private RecordingContext context;

    @Before
    public void setUp() {
        context = new RecordingContext(ApplicationProvider.getApplicationContext());
    }

    private void bootWithStatus(VpnTunnelService.TunnelStatus status) {
        new VpnTunnelStore(context).setTunnelStatus(status);
        new VpnServiceStarter().onReceive(context, new Intent(Intent.ACTION_BOOT_COMPLETED));
    }

    @Test
    public void startsIfConnectedAtShutdown() {
        bootWithStatus(VpnTunnelService.TunnelStatus.CONNECTED);
        assertNotNull(context.startedService);
        assertTrue(
            context.startedService.getBooleanExtra(VpnServiceStarter.AUTOSTART_EXTRA, false));
    }

    @Test
    public void startsIfNetworkWasDownAtShutdown() {
        bootWithStatus(VpnTunnelService.TunnelStatus.RECONNECTING);
        assertNotNull(context.startedService);
        assertTrue(
            context.startedService.getBooleanExtra(VpnServiceStarter.AUTOSTART_EXTRA, false));
    }

    @Test
    public void doesNotStartIfDisconnectedByUser() {
        bootWithStatus(VpnTunnelService.TunnelStatus.DISCONNECTED);
        assertNull(context.startedService);
    }
}

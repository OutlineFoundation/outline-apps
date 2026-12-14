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

import {invokeGoMethod, registerCallback} from './go_plugin';
import {
  StartRequestJson,
  TunnelStatus,
} from '../web/app/outline_server_repository/vpn';

/**
 * Ask Go to establish the requested tunnel. During startup restore on Windows,
 * the call can succeed while waiting for a gateway. The state callback reports
 * when forwarding is active.
 */
export async function establishVpn(
  tsRequest: StartRequestJson,
  isAutoConnect: boolean
) {
  const isLinux = process.platform === 'linux';
  const goRequest = {
    vpn: {
      id: tsRequest.id,
      // Linux avoids the interface and address left behind by old AppImage builds.
      // Windows uses the TAP adapter provisioned by add_tap_device.bat.
      interfaceName: isLinux ? 'outline-tun1' : 'outline-tap0',
      ipAddress: isLinux ? '10.0.85.5' : '10.0.85.2',
      dnsLinkLocalAddress: '169.254.113.53',
      ...(isLinux && {
        // NetworkManager configures this as a TUN connection.
        connectionName: 'Outline TUN Connection',
        routingTableId: 7113,
        routingPriority: 0x711e,
        protectionMark: 0x711e,
      }),
    },
    client: tsRequest.client,
    isAutoConnect,
  };
  await invokeGoMethod('EstablishVPN', JSON.stringify(goRequest));
}

/** Wait for Go to stop the active VPN and release its network resources. */
export async function closeVpn(): Promise<void> {
  await invokeGoMethod('CloseVPN', '');
}

export type VpnStateChangeCallback = (status: TunnelStatus, id: string) => void;

/**
 * Subscribe once at startup, before restoring a session. The callback receives
 * the UI status and tunnel ID for each native transition across sessions.
 */
export async function onVpnStateChanged(
  cb: VpnStateChangeCallback
): Promise<void> {
  if (!cb) {
    return;
  }

  const cbToken = await registerCallback(data => {
    const conn = JSON.parse(data) as VPNConnectionState;
    console.debug('VPN connection state changed', conn);
    switch (conn?.status) {
      case VPNConnConnected:
        cb(TunnelStatus.CONNECTED, conn.id);
        break;
      case VPNConnConnecting:
        cb(TunnelStatus.RECONNECTING, conn.id);
        break;
      case VPNConnDisconnecting:
        cb(TunnelStatus.DISCONNECTING, conn.id);
        break;
      case VPNConnDisconnected:
        cb(TunnelStatus.DISCONNECTED, conn.id);
        break;
    }
    return '';
  });

  await invokeGoMethod('SetVPNStateChangeListener', cbToken.toString());
}

//#region type definitions of VPNConnection in Go

// The following constants and types should be aligned with the corresponding definitions
// in `./client/go/outline/vpn/vpn.go`.

type VPNConnStatus = string;
const VPNConnConnecting: VPNConnStatus = 'Connecting';
const VPNConnConnected: VPNConnStatus = 'Connected';
const VPNConnDisconnecting: VPNConnStatus = 'Disconnecting';
const VPNConnDisconnected: VPNConnStatus = 'Disconnected';

interface VPNConnectionState {
  readonly id: string;
  readonly status: VPNConnStatus;
}

//#endregion type definitions of VPNConnection in Go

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
  const linuxOptions =
    process.platform === 'linux'
      ? {
          // TUN device name, use 'outline-tun1' to avoid conflict with old 'outline-tun0'
          // left behind on machines that previously ran the AppImage build:
          // https://github.com/OutlineFoundation/outline-apps/blob/client/linux/v1.14.0/client/electron/linux_proxy_controller/outline_proxy_controller.h#L203
          interfaceName: 'outline-tun1',

          // Network Manager connection name, Use "TUN Connection" instead of "VPN Connection"
          // because Network Manager has a dedicated "VPN Connection" concept that we did not implement
          connectionName: 'Outline TUN Connection',

          // TUN IP, use '10.0.85.5' to avoid conflict with old '10.0.85.1'
          // left behind on machines that previously ran the AppImage build:
          // https://github.com/OutlineFoundation/outline-apps/blob/client/linux/v1.14.0/client/electron/linux_proxy_controller/outline_proxy_controller.h#L204
          ipAddress: '10.0.85.5',

          // A "fake" local DNS resolver. Outline will intercept the real resolver at this address.
          // Must align with: client/go/outline/configregistry/outline_dns_intercept.go
          dnsLinkLocalAddress: '169.254.113.53',

          // Outline magic numbers, 7113 and 0x711E visually resembles "T L I E" in "ouTLInE"
          routingTableId: 7113,
          routingPriority: 0x711e,
          protectionMark: 0x711e,
        }
      : {};
  const goRequest = {
    vpn: {id: tsRequest.id, ...linuxOptions},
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

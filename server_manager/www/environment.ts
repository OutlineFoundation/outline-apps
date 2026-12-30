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

// The parts of the Capacitor bridge that the native iOS and Android hosts inject
// on `window`. Using the global, as with the Electron build's `fetchWithPin`,
// keeps the Capacitor packages out of the Manager's web build.

interface ManagementHttpRequest {
  method: string;
  url: string;
  /** Hex SHA-256 of the server's expected leaf certificate. */
  certSha256: string;
  headers?: Record<string, string>;
  body?: string;
}

interface ManagementHttpResponse {
  status: number;
  body?: string;
}

interface ManagementHttpPlugin {
  request(options: ManagementHttpRequest): Promise<ManagementHttpResponse>;
}

interface CapacitorBridge {
  /** True on the native iOS/Android hosts, false on the web. */
  isNativePlatform?(): boolean;
  Plugins?: {
    ManagementHttp?: ManagementHttpPlugin;
  };
}

declare global {
  interface Window {
    Capacitor?: CapacitorBridge;
  }
}

/** Whether the Manager is running in the iOS or Android app. */
export function isCapacitorNative(): boolean {
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

/** The native certificate-pinning plugin; undefined outside the mobile apps. */
export function getManagementHttp(): ManagementHttpPlugin | undefined {
  return window.Capacitor?.Plugins?.ManagementHttp;
}

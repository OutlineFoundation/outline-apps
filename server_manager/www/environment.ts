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

/**
 * Minimal, dependency-free view of the Capacitor runtime bridge that the native
 * iOS/Android host injects on `window`. We talk to it through this global rather
 * than importing `@capacitor/core`, mirroring how the Electron and browser
 * builds expose `fetchWithPin` as a global (see `types/preload.d.ts`). This
 * keeps the manager's web build decoupled from the Capacitor packages.
 */

/** Options accepted by the native `ManagementHttp` cert-pinning plugin. */
export interface ManagementHttpRequest {
  method: string;
  url: string;
  /** Hex SHA-256 of the server's expected leaf certificate. */
  certSha256: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface ManagementHttpResponse {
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

/** Whether the manager is running inside the native Capacitor host. */
export function isCapacitorNative(): boolean {
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

/**
 * The native cert-pinning HTTP plugin, if the Capacitor host registered it.
 * Returns `undefined` on the web, where callers should fall back to `fetch`.
 */
export function getManagementHttp(): ManagementHttpPlugin | undefined {
  return window.Capacitor?.Plugins?.ManagementHttp;
}

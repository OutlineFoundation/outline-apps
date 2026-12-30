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
 * Coarse platform information for metrics. Only the platform name and the OS
 * major version are reported, so the result cannot be used to fingerprint a
 * device. The platform name always comes from the platform layer, which knows
 * it for certain; the OS version is derived only from sources that are
 * trustworthy for that platform, and is "unknown" otherwise.
 */

export type PlatformName =
  | 'android'
  | 'ios'
  | 'macos'
  | 'windows'
  | 'linux'
  | 'browser'
  | 'unknown';

export interface PlatformInfo {
  platform: PlatformName;
  osMajor: string;
}

export const UNKNOWN_VERSION = 'unknown';

/**
 * Derives the OS major version from the browser user agent, only for the
 * platforms whose WebView reports it truthfully. Desktop Safari-style user
 * agents (iPad, macOS) are frozen at an old version, and Windows 11 reports
 * itself as Windows 10, so those are reported as unknown.
 */
export function osMajorFromUserAgent(
  platform: PlatformName,
  userAgent: string
): string {
  let match: RegExpMatchArray | null;
  switch (platform) {
    case 'android':
      match = userAgent.match(/Android (\d+)/);
      return match ? match[1] : UNKNOWN_VERSION;
    case 'ios':
      // Only iPhone user agents carry the version; iPads masquerade as macOS.
      match = userAgent.match(/iPhone OS (\d+)_/);
      return match ? match[1] : UNKNOWN_VERSION;
    default:
      return UNKNOWN_VERSION;
  }
}

/**
 * Derives the OS major version from the version string the operating system
 * itself reports (Electron's `process.getSystemVersion()`).
 */
export function osMajorFromSystemVersion(
  platform: PlatformName,
  systemVersion: string
): string {
  const parts = systemVersion.split('.');
  const major = parts[0];
  if (!major || !/^\d+$/.test(major)) {
    return UNKNOWN_VERSION;
  }
  if (platform === 'windows') {
    // Windows 11 still reports major version 10; builds from 22000 on are 11.
    const build = Number(parts[2]);
    if (major === '10' && Number.isFinite(build) && build >= 22000) {
      return '11';
    }
  }
  if (platform === 'linux') {
    // The kernel version says nothing about the distribution release.
    return UNKNOWN_VERSION;
  }
  return major;
}

/** Maps a Capacitor platform (`Capacitor.getPlatform()`) to a platform name. */
export function platformNameFromCapacitor(platform: string): PlatformName {
  switch (platform) {
    case 'android':
      return 'android';
    case 'ios':
      return 'ios';
    case 'web':
      return 'browser';
    default:
      return 'unknown';
  }
}

/** Maps a Node `process.platform` value to a platform name. */
export function platformNameFromNode(platform: string): PlatformName {
  switch (platform) {
    case 'win32':
      return 'windows';
    case 'darwin':
      return 'macos';
    case 'linux':
      return 'linux';
    default:
      return 'unknown';
  }
}

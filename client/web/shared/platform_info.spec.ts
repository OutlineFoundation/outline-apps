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

import {
  osMajorFromSystemVersion,
  osMajorFromUserAgent,
  platformNameFromCapacitor,
  platformNameFromNode,
} from './platform_info';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
// iPadOS and macOS WebViews report a frozen desktop Safari user agent.
const IPAD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

describe('osMajorFromUserAgent', () => {
  it('reads the Android version', () => {
    expect(osMajorFromUserAgent('android', ANDROID_UA)).toEqual('14');
  });

  it('reads the iPhone version', () => {
    expect(osMajorFromUserAgent('ios', IPHONE_UA)).toEqual('17');
  });

  it('does not trust the frozen iPad user agent', () => {
    expect(osMajorFromUserAgent('ios', IPAD_UA)).toEqual('unknown');
  });

  it('does not trust desktop user agents', () => {
    expect(
      osMajorFromUserAgent('windows', 'Mozilla/5.0 (Windows NT 10.0; Win64)')
    ).toEqual('unknown');
    expect(osMajorFromUserAgent('macos', IPAD_UA)).toEqual('unknown');
  });
});

describe('osMajorFromSystemVersion', () => {
  it('reads the macOS major version', () => {
    expect(osMajorFromSystemVersion('macos', '14.5.0')).toEqual('14');
  });

  it('distinguishes Windows 11 from Windows 10 by build number', () => {
    expect(osMajorFromSystemVersion('windows', '10.0.19045')).toEqual('10');
    expect(osMajorFromSystemVersion('windows', '10.0.22631')).toEqual('11');
  });

  it('reports Linux as unknown because the kernel version is not a release', () => {
    expect(osMajorFromSystemVersion('linux', '6.18.54')).toEqual('unknown');
  });

  it('handles garbage', () => {
    expect(osMajorFromSystemVersion('macos', '')).toEqual('unknown');
    expect(osMajorFromSystemVersion('macos', 'n/a')).toEqual('unknown');
  });
});

describe('platform names', () => {
  it('maps Capacitor platforms', () => {
    expect(platformNameFromCapacitor('android')).toEqual('android');
    expect(platformNameFromCapacitor('ios')).toEqual('ios');
    expect(platformNameFromCapacitor('web')).toEqual('browser');
  });

  it('maps Node platforms', () => {
    expect(platformNameFromNode('win32')).toEqual('windows');
    expect(platformNameFromNode('darwin')).toEqual('macos');
    expect(platformNameFromNode('linux')).toEqual('linux');
    expect(platformNameFromNode('freebsd')).toEqual('unknown');
  });
});

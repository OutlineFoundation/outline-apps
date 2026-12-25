// Copyright 2022 The Outline Authors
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

import {Fetcher, PathApiClient} from '@outline/infrastructure/path_api';

import {getManagementHttp, isCapacitorNative} from './environment';

async function fetchWrapper(request: HttpRequest): Promise<HttpResponse> {
  const response = await fetch(request.url, request);
  return {
    status: response.status,
    body: await response.text(),
  };
}

/** Encodes a binary (byte-per-char) string as lowercase hex. */
function binaryToHex(binary: string): string {
  let hex = '';
  for (let i = 0; i < binary.length; i++) {
    hex += binary.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Cert-pinned fetcher for the native Capacitor hosts (iOS/Android). Routes the
 * request through the `ManagementHttp` plugin — the mobile counterpart to the
 * Electron build's `fetchWithPin` — so WKWebView's inability to pin a
 * self-signed server certificate is bypassed by native code.
 *
 * @param fingerprint The expected leaf certificate hash, in binary encoding (as
 *   produced by `hexToString`); converted back to the hex form the plugin wants.
 */
function fetchViaCapacitor(
  request: HttpRequest,
  fingerprint: string
): Promise<HttpResponse> {
  const managementHttp = getManagementHttp();
  if (!managementHttp) {
    return Promise.reject(
      new Error('ManagementHttp plugin is not available on this host')
    );
  }
  return managementHttp.request({
    method: request.method,
    url: request.url,
    certSha256: binaryToHex(fingerprint),
    headers: request.headers,
    body: request.body,
  });
}

/**
 * @param fingerprint A SHA-256 hash of the expected leaf certificate, in binary encoding.
 * @returns An HTTP client that enforces `fingerprint`, if set.
 */
function makeFetcher(fingerprint?: string): Fetcher {
  if (fingerprint) {
    if (isCapacitorNative()) {
      return request => fetchViaCapacitor(request, fingerprint);
    }
    return request => fetchWithPin(request, fingerprint);
  }
  return fetchWrapper;
}

/**
 * @param base A valid URL
 * @param fingerprint A SHA-256 hash of the expected leaf certificate, in binary encoding.
 * @returns A fully initialized API client.
 */
export function makePathApiClient(
  base: string,
  fingerprint?: string
): PathApiClient {
  return new PathApiClient(base, makeFetcher(fingerprint));
}

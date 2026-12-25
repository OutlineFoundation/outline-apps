/**
 * Copyright 2026 The Outline Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {ManagementHttpMethod} from './definitions';
import {ManagementHttp} from './index';

/**
 * Structural mirror of `@outline/infrastructure/path_api`'s request/response
 * types. Declared here (rather than imported) so this helper stays self-contained
 * and does not pull the manager's build into the plugin package. The shapes must
 * stay in sync with `infrastructure/path_api.ts`.
 */
export interface HttpRequest {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  status: number;
  body?: string;
}

export type Fetcher = (request: HttpRequest) => Promise<HttpResponse>;

/**
 * Builds a {@link Fetcher} — compatible with `server_manager`'s `PathApiClient` —
 * that routes every request through the native pinning plugin, trusting the
 * server only when its leaf certificate matches `certSha256`.
 *
 * This is the mobile counterpart to the Electron build's `fetchWithPin`: wire a
 * `PathApiClient(base, makeManagementFetcher(fingerprint))` and the existing
 * `ShadowboxServer` management code works unchanged on iOS and Android.
 *
 * @param certSha256 The hex certificate fingerprint from the management config
 *   (`:` / spaces / case tolerated), i.e. the `certSha256` field — not the binary
 *   form the Electron `fetchWithPin` consumes.
 */
export function makeManagementFetcher(certSha256: string): Fetcher {
  return async (request: HttpRequest): Promise<HttpResponse> => {
    const response = await ManagementHttp.request({
      method: request.method as ManagementHttpMethod,
      url: request.url,
      certSha256,
      headers: request.headers,
      body: request.body,
    });
    return {status: response.status, body: response.body};
  };
}

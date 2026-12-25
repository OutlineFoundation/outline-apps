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

import {WebPlugin} from '@capacitor/core';

import type {
  ManagementHttpPlugin,
  ManagementRequest,
  ManagementResponse,
} from './definitions';

export class ManagementHttpWeb
  extends WebPlugin
  implements ManagementHttpPlugin
{
  async request(_options: ManagementRequest): Promise<ManagementResponse> {
    // A browser cannot pin or trust the server's self-signed certificate, and a
    // cross-origin call to the management API would be blocked by CORS. Pinned
    // management requests therefore require the native implementation; the web
    // target is only useful against the in-memory demo/mock server.
    throw this.unimplemented(
      'Pinned management requests require the native plugin (iOS/Android).'
    );
  }
}

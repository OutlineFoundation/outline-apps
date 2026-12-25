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

import {registerPlugin} from '@capacitor/core';

import type {ManagementHttpPlugin} from './definitions';

const ManagementHttp = registerPlugin<ManagementHttpPlugin>('ManagementHttp', {
  web: () => import('./web').then(m => new m.ManagementHttpWeb()),
});

export * from './definitions';
export {ManagementHttp};
export {makeManagementFetcher} from './fetcher';
export type {Fetcher, HttpRequest, HttpResponse} from './fetcher';

/*
 * Copyright 2026 The Outline Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {html} from 'lit';

import './index';
import type {DataSharingDialog} from './index';
import {localize} from '../../../testing/localize';

export default {
  title: 'Client/Root View/Data Sharing Dialog',
  component: 'data-sharing-dialog',
  args: {
    open: true,
    enabled: false,
  },
};

export const Example = ({open, enabled}: DataSharingDialog) =>
  html`<data-sharing-dialog
    .localize=${localize}
    .open=${open}
    .enabled=${enabled}
  ></data-sharing-dialog>`;

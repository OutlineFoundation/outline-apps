/*
  Copyright 2024 The Outline Authors
  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at
       http://www.apache.org/licenses/LICENSE-2.0
  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

import {html} from 'lit';

import './index';
import type {AboutView} from './index';
import {localize} from '../../testing/localize';

export default {
  title: 'Client/About View',
  component: 'contact-view',
  args: {
    build: 123456,
    version: '0.0.0-dev',
    donateUrl: 'https://donate.outline.org',
  },
};

export const Example = ({build, version, donateUrl}: AboutView) => html`
  <about-view
    build=${build}
    version=${version}
    .donateUrl=${donateUrl}
    .localize=${localize}
  ></about-view>
`;

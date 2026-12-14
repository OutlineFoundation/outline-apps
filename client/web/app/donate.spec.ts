/*
  Copyright 2026 The Outline Authors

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

import {DONATE_URL} from './donate';

describe('DONATE_URL', () => {
  it('points at the donation page over https', () => {
    const url = new URL(DONATE_URL);
    expect(url.protocol).toEqual('https:');
    expect(url.hostname).toEqual('donate.outline.org');
  });

  it('is tagged as coming from the client', () => {
    const url = new URL(DONATE_URL);
    expect(url.searchParams.get('utm_source')).toEqual('outline-client');
    expect(url.searchParams.get('utm_medium')).toEqual('app');
  });
});

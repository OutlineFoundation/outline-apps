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

import './bandwidth';

import {ServerMetricsBandwidthRow} from './bandwidth';

describe('ServerMetricsBandwidthRow', () => {
  let el: ServerMetricsBandwidthRow;
  beforeEach(async () => {
    el = document.createElement(
      'server-metrics-bandwidth-row'
    ) as ServerMetricsBandwidthRow;
    el.localize = (msgId: string) => msgId;
    el.locations = [];
    el.metrics = {dataTransferred: {bytes: 100}};
    el.dataLimitBytes = 1000;
    document.body.appendChild(el);
    await el.updateComplete;
  });
  afterEach(() => {
    el.remove();
  });

  it('does not reflect bandwidthLimitWarning below the threshold', () => {
    expect(el.bandwidthLimitWarning).toBeFalse();
    expect(el.hasAttribute('bandwidthLimitWarning')).toBeFalse();
  });

  it('reflects bandwidthLimitWarning once usage crosses the threshold', async () => {
    el.metrics = {dataTransferred: {bytes: 900}};
    await el.updateComplete;

    expect(el.bandwidthLimitWarning).toBeTrue();
    expect(el.hasAttribute('bandwidthLimitWarning')).toBeTrue();
  });

  it('does not reflect bandwidthLimitWarning without a data limit', async () => {
    el.metrics = {dataTransferred: {bytes: 900}};
    el.dataLimitBytes = 0;
    await el.updateComplete;

    expect(el.hasAttribute('bandwidthLimitWarning')).toBeFalse();
  });
});

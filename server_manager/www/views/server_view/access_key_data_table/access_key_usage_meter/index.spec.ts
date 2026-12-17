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

import './index';

import {AccessKeyUsageMeter} from './index';

describe('AccessKeyUsageMeter', () => {
  let el: AccessKeyUsageMeter;
  beforeEach(async () => {
    el = document.createElement(
      'access-key-usage-meter'
    ) as AccessKeyUsageMeter;
    el.language = 'en';
    el.localize = (msgId: string) => msgId;
    el.dataLimitBytes = 1000;
    el.dataUsageBytes = 100;
    document.body.appendChild(el);
    await el.updateComplete;
  });
  afterEach(() => {
    el.remove();
  });

  it('does not reflect dataLimitWarning below the threshold', () => {
    expect(el.dataLimitWarning).toBeFalse();
    expect(el.hasAttribute('dataLimitWarning')).toBeFalse();
  });

  it('reflects dataLimitWarning once usage crosses the threshold', async () => {
    el.dataUsageBytes = 900;
    await el.updateComplete;

    expect(el.dataLimitWarning).toBeTrue();
    expect(el.hasAttribute('dataLimitWarning')).toBeTrue();
  });

  it('applies the warning style once usage crosses the threshold', async () => {
    const label = el.shadowRoot.querySelector('label');
    const normalColor = getComputedStyle(label).color;

    el.dataUsageBytes = 900;
    await el.updateComplete;

    expect(getComputedStyle(label).color).not.toBe(normalColor);
  });

  it('removes the dataLimitWarning attribute when usage drops again', async () => {
    el.dataUsageBytes = 900;
    await el.updateComplete;
    el.dataUsageBytes = 100;
    await el.updateComplete;

    expect(el.hasAttribute('dataLimitWarning')).toBeFalse();
  });

  it('reflects dataLimitWarning when created over the threshold', async () => {
    const overLimit = document.createElement(
      'access-key-usage-meter'
    ) as AccessKeyUsageMeter;
    overLimit.localize = (msgId: string) => msgId;
    overLimit.dataLimitBytes = 1000;
    overLimit.dataUsageBytes = 900;
    document.body.appendChild(overLimit);
    await overLimit.updateComplete;

    expect(overLimit.hasAttribute('dataLimitWarning')).toBeTrue();
    overLimit.remove();
  });
});

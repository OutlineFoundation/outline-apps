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

import {InMemoryStorage} from '@outline/infrastructure/memory_storage';

import {readMetricsConsent, writeMetricsConsent} from './metrics_consent';
import {Settings, SettingsKey} from './settings';

describe('metrics consent', () => {
  it('is undefined until the dialog has been answered', () => {
    const settings = new Settings(new InMemoryStorage());
    expect(readMetricsConsent(settings)).toBeUndefined();
  });

  it('round-trips the choice to share', () => {
    const storage = new InMemoryStorage();
    writeMetricsConsent(new Settings(storage), true);
    expect(readMetricsConsent(new Settings(storage))).toBeTrue();
  });

  it('persists an opt-out as answered', () => {
    const storage = new InMemoryStorage();
    writeMetricsConsent(new Settings(storage), false);
    expect(readMetricsConsent(new Settings(storage))).toBeFalse();
  });

  it('reads anything but "true" as off', () => {
    const settings = new Settings(new InMemoryStorage());
    settings.set(SettingsKey.METRICS_ENABLED, 'yes');
    expect(readMetricsConsent(settings)).toBeFalse();
  });
});

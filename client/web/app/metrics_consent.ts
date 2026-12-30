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

import {Settings, SettingsKey} from './settings';

/**
 * Returns whether the user chose to share anonymous statistics, or undefined
 * if the user has not answered the data sharing dialog yet.
 */
export function readMetricsConsent(settings: Settings): boolean | undefined {
  const value = settings.get(SettingsKey.METRICS_ENABLED);
  return value === undefined ? undefined : value === 'true';
}

/** Persists the user's choice, which also marks the dialog as answered. */
export function writeMetricsConsent(settings: Settings, enabled: boolean) {
  settings.set(SettingsKey.METRICS_ENABLED, String(enabled));
}

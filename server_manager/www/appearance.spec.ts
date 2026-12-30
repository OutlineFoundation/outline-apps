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

import {
  Appearance,
  isDarkAppearance,
  loadAppearance,
  saveAppearance,
} from './appearance';

describe('appearance', () => {
  it('follows the system by default', () => {
    expect(loadAppearance(new InMemoryStorage())).toEqual(Appearance.SYSTEM);
  });

  it('restores the saved appearance', () => {
    const storage = new InMemoryStorage();
    saveAppearance(storage, Appearance.DARK);
    expect(loadAppearance(storage)).toEqual(Appearance.DARK);
  });

  it('falls back to the system for an invalid value', () => {
    const storage = new InMemoryStorage();
    storage.setItem('appearance', 'sepia');
    expect(loadAppearance(storage)).toEqual(Appearance.SYSTEM);
  });

  it('only consults the system when following it', () => {
    expect(isDarkAppearance(Appearance.SYSTEM, true)).toBeTrue();
    expect(isDarkAppearance(Appearance.SYSTEM, false)).toBeFalse();
    expect(isDarkAppearance(Appearance.DARK, false)).toBeTrue();
    expect(isDarkAppearance(Appearance.LIGHT, true)).toBeFalse();
  });
});

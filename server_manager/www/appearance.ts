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

/** The theme options of the phone layout. Mirrors the Outline Client's. */
export enum Appearance {
  LIGHT = 'light',
  DARK = 'dark',
  SYSTEM = 'system',
}

const APPEARANCE_STORAGE_KEY = 'appearance';

/** Returns the saved appearance, or SYSTEM if there is none or it is invalid. */
export function loadAppearance(storage: Storage): Appearance {
  const saved = storage.getItem(APPEARANCE_STORAGE_KEY) as Appearance;
  return Object.values(Appearance).includes(saved) ? saved : Appearance.SYSTEM;
}

export function saveAppearance(storage: Storage, appearance: Appearance) {
  storage.setItem(APPEARANCE_STORAGE_KEY, appearance);
}

/** Whether the dark theme applies, given the system's own preference. */
export function isDarkAppearance(
  appearance: Appearance,
  isSystemDark: boolean
): boolean {
  return (
    appearance === Appearance.DARK ||
    (appearance === Appearance.SYSTEM && isSystemDark)
  );
}

/**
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

import {fixture, html} from '@open-wc/testing';

import './app-root.js';

describe('app-root', () => {
  // On iOS, activating a button with VoiceOver sends a touch to the button's
  // innermost element, then a click to the button itself.
  it('does not cancel clicks sent by VoiceOver', async () => {
    const button = await fixture<HTMLButtonElement>(
      html`<button><span>Connect</span></button>`
    );
    const onClick = jasmine.createSpy('onClick');
    button.addEventListener('click', onClick);

    button.querySelector('span')!.dispatchEvent(
      Object.assign(new Event('touchend', {bubbles: true, composed: true}), {
        changedTouches: [{identifier: 0}],
      })
    );
    button.click();

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

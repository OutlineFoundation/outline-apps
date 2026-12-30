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

import {fixture, html, nextFrame} from '@open-wc/testing';

import '../../../ui_components/app-root.js';

import type {RootNavigation} from './index';
import type {RootHeader} from '../root_header';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AppRoot = any;

describe('navigation drawer', () => {
  let root: AppRoot;
  let layout: HTMLElement;
  let drawer: RootNavigation;
  let header: RootHeader;

  beforeEach(async () => {
    root = await fixture<AppRoot>(html`<app-root></app-root>`);
    ({layout, drawer, header} = root.$);
  });

  it('takes focus and blocks the page behind it while open', async () => {
    expect(layout.hasAttribute('inert')).toBeFalse();

    root.openDrawer();
    await drawer.updateComplete;

    expect(layout.hasAttribute('inert')).toBeTrue();
    expect(drawer.shadowRoot!.activeElement?.localName).toBe('nav');
  });

  it('returns focus to the header when it closes', async () => {
    root.openDrawer();
    await drawer.updateComplete;

    root.closeDrawer();
    await nextFrame();

    expect(layout.hasAttribute('inert')).toBeFalse();
    expect(header.shadowRoot!.activeElement?.localName).toBe('md-icon-button');
  });

  it('closes when the current page is chosen', () => {
    root.openDrawer();

    root.changePage(root.page);

    expect(root.drawerOpen).toBeFalse();
  });

  it('asks to be closed when Escape is pressed', async () => {
    const onHide = jasmine.createSpy('onHide');
    drawer.addEventListener('HideNavigation', onHide);
    root.openDrawer();
    await drawer.updateComplete;

    drawer
      .shadowRoot!.querySelector('nav')!
      .dispatchEvent(
        new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})
      );

    expect(onHide).toHaveBeenCalledTimes(1);
  });
});

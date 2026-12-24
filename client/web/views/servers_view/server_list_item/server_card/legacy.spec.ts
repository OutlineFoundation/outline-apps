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

import {fixture, html, nextFrame, oneEvent} from '@open-wc/testing';

import {ServerHeroCard} from './legacy';
import {ServerConnectionType, ServerListItem, ServerListItemEvent} from '..';
import {localize} from '../../../../testing/localize';
import {ServerConnectionState} from '../../server_connection_indicator';

// Regression tests for the accessibility of the connect control in the hero
// card (issue #2670): a VoiceOver user reported that the connect "button" was
// announced over a large, misplaced area and could not be activated. The fix
// keeps the connection indicator decorative and routes the connect action
// through the labeled footer button, which is a real, operable control.
describe('ServerHeroCard connect control accessibility', () => {
  let el: ServerHeroCard;

  const server: ServerListItem = {
    disabled: false,
    id: 'server-id',
    name: 'My Server',
    address: '1.0.0.127',
    connectionState: ServerConnectionState.DISCONNECTED,
    connectionType: ServerConnectionType.COMPLETE,
  };

  beforeEach(async () => {
    el = await fixture(html`
      <server-hero-card
        .localize=${localize}
        .server=${server}
      ></server-hero-card>
    `);
    await nextFrame();
  });

  it('is defined', () => {
    expect(el).toBeInstanceOf(ServerHeroCard);
  });

  it('keeps the connection indicator decorative and out of the focus order', () => {
    const indicator = el.shadowRoot!.querySelector(
      'server-connection-indicator'
    )!;

    // Hidden from assistive technology so VoiceOver does not announce a large,
    // misplaced phantom "button" over the indicator.
    expect(indicator.getAttribute('aria-hidden')).toBe('true');
    // Not a focusable control: no button role and no tab stop.
    expect(indicator.hasAttribute('role')).toBe(false);
    expect(indicator.hasAttribute('tabindex')).toBe(false);
  });

  it('exposes a labeled connect button as the accessible control', () => {
    const connectButton = el.shadowRoot!.querySelector('md-text-button')!;

    expect(connectButton).not.toBeNull();
    expect(connectButton.textContent!.trim()).toBe(
      localize('connect-button-label')
    );
  });

  it('dispatches a connect event when the connect button is activated', async () => {
    const connectButton = el.shadowRoot!.querySelector(
      'md-text-button'
    ) as HTMLElement;
    const listener = oneEvent(el, ServerListItemEvent.CONNECT);

    connectButton.click();

    const {detail} = await listener;
    expect(detail.serverId).toBe(server.id);
  });
});

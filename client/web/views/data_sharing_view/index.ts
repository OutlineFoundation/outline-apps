/*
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

import {LitElement, html, css} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';

/**
 * The data sharing page: a single switch that turns anonymous statistics on or
 * off, with the text that explains what is shared.
 *
 * Fires `MetricsConsentChanged` with `{enabled}` on every change.
 */
@customElement('data-sharing-view')
export class DataSharingView extends LitElement {
  @property({type: Object}) localize: (key: string) => string = msg => msg;
  @property({type: Boolean}) enabled = false;

  @query('md-switch') private switchEl: HTMLElement & {selected: boolean};

  static styles = css`
    :host {
      height: 100%;
      width: 100%;
      background-color: var(--outline-background);
      color: var(--outline-text-color);
      display: block;
    }

    /*
     * Laid out like the lists of the other settings pages, but not an md-list:
     * that element takes its items out of the tab order, and the switch with
     * them.
     */
    .list {
      background-color: var(--outline-background);
      color: var(--outline-text-color);
      padding: 8px 0;
    }

    md-list-item {
      cursor: pointer;
      position: relative;
      --md-list-item-label-text-color: var(--outline-text-color);
      --md-list-item-headline-color: var(--outline-text-color);
      --md-list-item-supporting-text-color: var(--outline-label-color);
      color: var(--outline-text-color);
      margin: 4px 0;
    }

    md-icon {
      color: var(--outline-text-color);
      font-size: 24px;
    }

    md-switch {
      /* The colours of the switch while it is off, which follow the theme. */
      --md-sys-color-surface-container-highest: var(--outline-card-background);
      --md-sys-color-outline: var(--outline-label-color);
      --md-sys-color-on-surface-variant: var(--outline-label-color);
      --md-sys-color-on-surface: var(--outline-text-color);
      --md-switch-selected-handle-color: var(--outline-white);
      --md-switch-selected-hover-handle-color: var(--outline-white);
      --md-switch-selected-focus-handle-color: var(--outline-white);
      --md-switch-selected-pressed-handle-color: var(--outline-white);
      --md-switch-selected-track-color: var(--outline-primary);
      --md-switch-selected-hover-track-color: var(--outline-primary);
      --md-switch-selected-focus-track-color: var(--outline-primary);
      --md-switch-selected-pressed-track-color: var(--outline-primary);
    }
  `;

  render() {
    const label = this.localize('data-sharing-enable');
    return html`
      <div class="list" role="list">
        <md-list-item @click=${this.handleItemClick}>
          <md-icon slot="start">insights</md-icon>
          <md-ripple></md-ripple>
          <div slot="headline">${label}</div>
          <div slot="supporting-text">
            ${this.localize('data-sharing-text')}
          </div>
          <md-switch
            slot="end"
            aria-label=${label}
            .selected=${this.enabled}
            @change=${this.handleChange}
          ></md-switch>
        </md-list-item>
      </div>
    `;
  }

  // A click anywhere on the row toggles the switch, as if it had been clicked.
  private handleItemClick(event: Event) {
    if (!event.composedPath().includes(this.switchEl)) {
      this.switchEl.click();
    }
  }

  private handleChange() {
    this.enabled = this.switchEl.selected;
    this.dispatchEvent(
      new CustomEvent('MetricsConsentChanged', {
        bubbles: true,
        composed: true,
        detail: {enabled: this.enabled},
      })
    );
  }
}

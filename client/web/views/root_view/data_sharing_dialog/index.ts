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
import {customElement, property} from 'lit/decorators.js';

/**
 * The first-launch data sharing dialog, shown after the privacy
 * acknowledgement and styled like it. It cannot be dismissed; the user must
 * press Continue. Fires `MetricsConsentConfirmed` with `{enabled}`.
 */
@customElement('data-sharing-dialog')
export class DataSharingDialog extends LitElement {
  @property({type: Object}) localize!: (key: string) => string;
  @property({type: Boolean}) open: boolean = false;
  // The state of the switch. The dialog owns it until Continue is pressed.
  @property({type: Boolean}) enabled: boolean = false;

  static styles = css`
    :host {
      --md-sys-color-primary: var(--outline-primary);
      --md-sys-shape-corner-extra-large: 2px;
      --md-sys-shape-corner-full: 2px;
    }

    md-dialog {
      --md-dialog-container-color: var(
        --outline-comms-dialog-primary-background-color
      );
      --md-dialog-supporting-text-color: var(
        --outline-comms-dialog-primary-text-color
      );

      text-align: center;
      min-width: 100svw;
      min-width: 100vw;
      min-height: 100svh;
      min-height: 100vh;
      margin: 0;
    }

    article {
      display: flex;
      flex-direction: column;
      min-height: calc(100vh - 250px);
      margin: 24px auto;
      max-width: 600px;
      min-width: 300px;
      padding: 24px 12px;
      width: 70vw;
    }

    article > figure {
      align-items: center;
      justify-content: center;
      display: flex;
      flex-grow: 1;
    }

    figure md-icon {
      --md-icon-size: 112px;
      color: var(--outline-primary);
    }

    h2 {
      line-height: 28px;
    }

    p {
      color: var(--outline-comms-dialog-secondary-text-color);
    }

    label {
      align-items: center;
      cursor: pointer;
      display: flex;
      font-weight: bold;
      gap: var(--outline-gutter);
      justify-content: center;
      margin-top: var(--outline-gutter);
    }

    md-switch {
      /* The dialog squares off its buttons; the switch keeps its own shape. */
      --md-switch-track-shape: 9999px;
      --md-switch-handle-shape: 9999px;
      --md-switch-state-layer-shape: 9999px;
      /* The colours of the switch while it is off, on the dark background. */
      --md-sys-color-surface-container-highest: transparent;
      --md-sys-color-outline: var(--outline-comms-dialog-secondary-text-color);
      --md-sys-color-on-surface-variant: var(
        --outline-comms-dialog-secondary-text-color
      );
      --md-sys-color-on-surface: var(--outline-comms-dialog-primary-text-color);
      --md-switch-selected-handle-color: var(--outline-white);
      --md-switch-selected-hover-handle-color: var(--outline-white);
      --md-switch-selected-focus-handle-color: var(--outline-white);
      --md-switch-selected-pressed-handle-color: var(--outline-white);
      --md-switch-selected-track-color: var(--outline-primary);
      --md-switch-selected-hover-track-color: var(--outline-primary);
      --md-switch-selected-focus-track-color: var(--outline-primary);
      --md-switch-selected-pressed-track-color: var(--outline-primary);
      flex-shrink: 0;
    }

    /* On a short screen, drop the picture so the switch stays in view. */
    @media (max-height: 600px) {
      article {
        margin: 0 auto;
        min-height: 0;
        padding: 12px;
      }

      article > figure {
        display: none;
      }
    }

    fieldset {
      align-items: center;
      border: none;
      display: flex;
      gap: 16px;
      justify-content: center;
      text-transform: uppercase;
    }
  `;

  render() {
    const label = this.localize('data-sharing-enable');
    return html`
      <md-dialog
        .open=${this.open}
        @cancel=${(event: Event) => event.preventDefault()}
        quick
      >
        <article slot="content">
          <figure>
            <md-icon>insights</md-icon>
          </figure>
          <h2>${this.localize('data-sharing-title')}</h2>
          <p>${this.localize('data-sharing-text')}</p>
          <label>
            <span>${label}</span>
            <md-switch
              aria-label=${label}
              .selected=${this.enabled}
              @change=${this.handleChange}
            ></md-switch>
          </label>
        </article>
        <fieldset slot="actions">
          <md-filled-button @click="${this.handleContinue}" autofocus>
            ${this.localize('data-sharing-continue')}
          </md-filled-button>
        </fieldset>
      </md-dialog>
    `;
  }

  private handleChange(event: Event) {
    this.enabled = (event.target as HTMLElement & {selected: boolean}).selected;
  }

  private handleContinue() {
    this.dispatchEvent(
      new CustomEvent('MetricsConsentConfirmed', {
        bubbles: true,
        composed: true,
        detail: {enabled: this.enabled},
      })
    );
  }
}

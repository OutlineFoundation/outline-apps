/*
  Copyright 2018 The Outline Authors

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

import '@material/mwc-button';

import {css, html, LitElement} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

/**
 * Asks the user whether to share metrics. Fires `EnableMetricsRequested` or
 * `DisableMetricsRequested` depending on the answer.
 */
@customElement('outline-metrics-option-dialog')
export class OutlineMetricsOptionDialog extends LitElement {
  @property({attribute: false}) localize: Localizer;

  @query('#metricsEnabledDialog') private dialog: HTMLDialogElement;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        .link {
          text-decoration: underline;
          color: rgba(0, 0, 0, 0.54);
        }
      `,
    ];
  }

  render() {
    return html`
      <dialog
        id="metricsEnabledDialog"
        @cancel=${(e: Event) => e.preventDefault()}
      >
        <div class="dialogBanner"><img src="images/metrics.png" /></div>
        <h3>${this.localize('metrics-title')}</h3>
        <p>
          ${unsafeHTML(
            this.localize(
              'metrics-description',
              'openLink',
              '<a class=link href=https://getoutline.org/policies/data-collection>',
              'closeLink',
              '</a>'
            )
          )}
        </p>
        <div class="buttons">
          <mwc-button @click=${() => this.answer('DisableMetricsRequested')}
            >${this.localize('metrics-skip')}</mwc-button
          >
          <mwc-button
            autofocus
            @click=${() => this.answer('EnableMetricsRequested')}
            >${this.localize('metrics-share')}</mwc-button
          >
        </div>
      </dialog>
    `;
  }

  showMetricsOptInDialog() {
    this.dialog.showModal();
  }

  private answer(eventName: string) {
    this.dialog.close();
    this.dispatchEvent(
      new CustomEvent(eventName, {bubbles: true, composed: true})
    );
  }
}

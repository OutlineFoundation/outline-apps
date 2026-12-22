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

import '@material/web/button/text-button.js';

import {css, html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

/**
 * Asks the user to accept the terms of service. Fires `TermsOfServiceAccepted` when they do.
 */
@customElement('outline-tos-view')
export class OutlineTosView extends LitElement {
  @property({attribute: false}) localize: Localizer;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        :host {
          background-color: #263238;
          height: 100%;
          width: 100%;
          position: absolute;
          z-index: 1000;
        }
        .container {
          height: 85%;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        #logo {
          width: 300px;
          height: 300px;
        }
        #tos {
          align-items: center;
          color: #fff;
          display: flex;
          justify-content: center;
          padding: 24px;
          text-align: center;
        }
        a {
          color: var(--primary-green);
        }
        md-text-button {
          --md-sys-color-primary: #fff;
          margin-inline-start: 12px;
        }
      `,
    ];
  }

  render() {
    return html`
      <div class="container">
        <img id="logo" src="images/tos-icon.png" />
      </div>
      <div id="tos">
        <span
          >${unsafeHTML(
            this.localize(
              'terms-of-service',
              'openLink',
              '<a href=https://getoutline.org/policies/terms-of-service>',
              'closeLink',
              '</a>'
            )
          )}</span
        >
        <md-text-button @click=${this.acceptTermsOfService}
          >${this.localize('okay')}</md-text-button
        >
      </div>
    `;
  }

  private acceptTermsOfService() {
    this.dispatchEvent(
      new CustomEvent('TermsOfServiceAccepted', {bubbles: true, composed: true})
    );
  }
}

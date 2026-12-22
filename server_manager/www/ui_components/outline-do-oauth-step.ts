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

import '@material/web/button/outlined-button.js';
import './outline-step-view';

import {css, html, LitElement} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

/** Styles shared by the steps that walk the user through connecting a cloud account. */
export const OAUTH_STEP_STYLES = css`
  .container {
    display: flex;
    flex-direction: column;
    justify-content: center;
    height: 100%;
    align-items: center;
    padding: 132px 0;
    font-size: 14px;
  }
  #connectAccount img {
    width: 48px;
    height: 48px;
    margin-bottom: 12px;
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: space-between;
    margin: 24px 0;
    padding: 24px;
    background: var(--background-contrast-color);
    box-shadow:
      0 0 2px 0 rgba(0, 0, 0, 0.14),
      0 2px 2px 0 rgba(0, 0, 0, 0.12),
      0 1px 3px 0 rgba(0, 0, 0, 0.2);
    border-radius: 2px;
  }
  @media (min-width: 1025px) {
    .card {
      /* Set min with for the card to grow responsively. */
      min-width: 600px;
    }
  }
  .card p {
    color: var(--light-gray);
    width: 100%;
    text-align: center;
  }
  .card md-outlined-button {
    --md-sys-color-primary: var(--light-gray);
    --md-outlined-button-outline-color: rgba(255, 255, 255, 0.12);
    --md-outlined-button-disabled-label-text-color: var(--medium-gray);
    --md-outlined-button-disabled-label-text-opacity: 1;
    --md-outlined-button-disabled-outline-color: rgba(255, 255, 255, 0.12);
    --md-outlined-button-disabled-outline-opacity: 1;
  }
  /* Mirror images */
  :host(:dir(rtl)) .mirror {
    transform: scaleX(-1);
  }
`;

type OauthPage =
  | 'connectAccount'
  | 'verifyEmail'
  | 'enterBilling'
  | 'accountActive';

@customElement('outline-do-oauth-step')
export class OutlineDoOauthStep extends LitElement {
  @property({attribute: false}) localize: Localizer;
  @property({attribute: false}) onCancel: () => void;

  @state() private currentPage: OauthPage = 'connectAccount';

  static get styles() {
    return [COMMON_STYLES, OAUTH_STEP_STYLES];
  }

  render() {
    return html`
      <outline-step-view
        id="connectAccount"
        ?hidden=${this.currentPage !== 'connectAccount'}
      >
        <span slot="step-title">${this.localize('oauth-connect-title')}</span>
        <span slot="step-description"
          >${this.localize('oauth-connect-description')}</span
        >
        <div class="card">
          <div class="container">
            <img src="images/digital_ocean_logo.svg" />
            <p>${this.localize('oauth-connect-tag')}</p>
          </div>
          <md-outlined-button class="fullwidth" @click=${this.cancelTapped}
            >${this.localize('cancel')}</md-outlined-button
          >
        </div>
      </outline-step-view>

      <outline-step-view
        id="verifyEmail"
        ?hidden=${this.currentPage !== 'verifyEmail'}
      >
        <span slot="step-title"
          >${this.localize('oauth-activate-account')}</span
        >
        <span slot="step-description">${this.localize('oauth-verify')}</span>
        <div class="card">
          <div class="container">
            <img class="mirror" src="images/do_oauth_email.svg" />
            <p>${this.localize('oauth-verify-tag')}</p>
          </div>
          <md-outlined-button class="fullwidth" @click=${this.cancelTapped}
            >${this.localize('oauth-sign-out')}</md-outlined-button
          >
        </div>
      </outline-step-view>

      <outline-step-view
        id="enterBilling"
        ?hidden=${this.currentPage !== 'enterBilling'}
      >
        <span slot="step-title"
          >${this.localize('oauth-activate-account')}</span
        >
        <span slot="step-description">${this.localize('oauth-billing')}</span>
        <div class="card">
          <div class="container">
            <img class="mirror" src="images/do_oauth_billing.svg" />
            <p>${this.localize('oauth-billing-tag')}</p>
          </div>
          <md-outlined-button class="fullwidth" @click=${this.cancelTapped}
            >${this.localize('oauth-sign-out')}</md-outlined-button
          >
        </div>
      </outline-step-view>

      <outline-step-view
        id="accountActive"
        ?hidden=${this.currentPage !== 'accountActive'}
      >
        <span slot="step-title"
          >${this.localize('oauth-activate-account')}</span
        >
        <span slot="step-description"
          >${this.localize('oauth-account-active')}</span
        >
        <div class="card">
          <div class="container">
            <img class="mirror" src="images/do_oauth_done.svg" />
            <p>${this.localize('oauth-account-active-tag')}</p>
          </div>
          <md-outlined-button class="fullwidth" disabled
            >${this.localize('oauth-sign-out')}</md-outlined-button
          >
        </div>
      </outline-step-view>
    `;
  }

  private cancelTapped() {
    if (this.onCancel) {
      this.onCancel();
    }
  }

  showEmailVerification() {
    this.currentPage = 'verifyEmail';
  }

  showBilling() {
    this.currentPage = 'enterBilling';
  }

  showAccountActive() {
    this.currentPage = 'accountActive';
  }

  showConnectAccount() {
    this.currentPage = 'connectAccount';
  }
}

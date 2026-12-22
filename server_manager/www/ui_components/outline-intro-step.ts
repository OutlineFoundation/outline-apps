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
import '@material/web/icon/icon.js';
import './outline-step-view';
import './style.css';

import {css, html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

const OPEN_LINK_FREE_TIER =
  '<a href="https://cloud.google.com/free/docs/gcp-free-tier#compute">';
const OPEN_LINK_IP_PRICE =
  '<a href="https://cloud.google.com/vpc/network-pricing#ipaddress">';
const OPEN_LINK_FREE_TRIAL =
  '<a href="https://cloud.google.com/free/docs/gcp-free-tier/#free-trial">';
const CLOSE_LINK = '<md-icon>open_in_new</md-icon></a>';

/**
 * Lets the user choose where to set up a server. Fires one of these events depending on the choice:
 * `ConnectDigitalOceanAccountRequested`, `CreateDigitalOceanServerRequested`,
 * `ConnectGcpAccountRequested`, `CreateGcpServerRequested`, `SetUpGcpRequested`,
 * `SetUpAwsRequested` or `SetUpGenericCloudProviderRequested`.
 */
@customElement('outline-intro-step')
export class OutlineIntroStep extends LitElement {
  @property({type: String}) digitalOceanAccountName: string = null;
  @property({type: String}) gcpAccountName: string = null;
  @property({attribute: false}) localize: Localizer;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        :host {
          text-align: center;
          --do-blue: #1565c0;
          --gcp-blue: #4285f4;
          --aws-orange: #ff9900;
          --manual-server-green: #00bfa5;
        }
        .container {
          display: flex;
          flex-flow: row wrap;
          padding: 12px 0;
        }
        .card {
          background-color: var(--background-contrast-color);
          display: flex;
          flex-direction: column;
          flex: 1 0 40%;
          justify-content: space-between;
          padding: 16px 24px 12px 24px;
          margin-block: 12px 0;
          margin-inline: 0 12px;
          height: 320px;
          text-align: start;
          color: var(--medium-gray);
          font-weight: normal;
          border-radius: 2px;
          /* For shadows and hover/click colours. */
          transition: 135ms;
          /* Whole card is clickable. */
          cursor: pointer;
          box-shadow:
            0 3px 1px -2px rgba(0, 0, 0, 0.02),
            0 2px 2px 0 rgba(0, 0, 0, 0.14),
            0 1px 5px 0 rgba(0, 0, 0, 0.12);
        }
        /* Card shadows (common to all cards). */
        .card:hover {
          box-shadow:
            0 2px 4px -1px rgba(0, 0, 0, 0.2),
            0 4px 5px 0 rgba(0, 0, 0, 0.1),
            0 1px 10px 0 rgba(0, 0, 0, 0.2);
        }
        .card:active {
          box-shadow:
            0 5px 5px -3px rgba(0, 0, 0, 0.2),
            0 8px 10px 1px rgba(0, 0, 0, 0.14),
            0 3px 14px 2px rgba(0, 0, 0, 0.12);
        }
        /* Non-DigitalOcean card background colours (get darker, inactive -> active). */
        .card:hover {
          background: rgba(38, 50, 56, 0.16);
        }
        .card .card-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 24px;
          color: var(--light-gray);
        }
        .card .card-body {
          flex: 6; /* for spacing */
        }
        .card p {
          color: var(--medium-gray);
          margin: 0;
        }
        .card .tag {
          font-weight: 500;
          letter-spacing: 0.05em;
          font-size: 10px;
          text-transform: uppercase;
        }
        .card-title {
          font-size: 20px;
          line-height: 32px;
          flex: 2; /* for spacing */
          color: var(--light-gray);
        }
        .card img {
          margin-top: 11px;
        }
        .card .description {
          letter-spacing: 0;
          line-height: 24px;
        }
        .card .description ul {
          margin-top: 0px;
          padding-inline-start: 16px;
        }
        .card .description ul li {
          margin-bottom: 8px;
        }
        .card .description md-icon {
          --md-icon-size: 16px;
          margin-inline-start: 4px;
          vertical-align: middle;
        }
        .card-footer {
          padding-top: 12px;
          border-top: 1px solid var(--border-color);
        }
        .card-footer md-text-button {
          --md-sys-color-primary: var(--light-gray);
          letter-spacing: 0.75px;
        }

        /* DigitalOcean */
        #digital-ocean img {
          height: 22px;
          width: 22px;
        }
        .card#digital-ocean .tag,
        .card#digital-ocean .email {
          color: var(--medium-gray);
        }
        #digital-ocean .description ul {
          list-style-image: url('images/check_white.svg');
        }
        /* Reverse check icon for RTL languages */
        :host(:dir(rtl)) #digital-ocean .description ul {
          list-style-image: url('images/check_white_rtl.svg');
        }
        /* DigitalOcean card background colours (gets brighter, inactive -> active). */
        .card#digital-ocean {
          background: var(--do-blue);
        }
        .card#digital-ocean:hover {
          background: rgba(28, 103, 189, 0.92);
        }

        /* Google Cloud Platform */
        .card#gcp .tag {
          color: var(--gcp-blue);
        }
        #gcp .description ul {
          list-style-image: url('images/check_blue.svg');
        }
        :host(:dir(rtl)) #gcp .description ul {
          list-style-image: url('images/check_blue_rtl.svg');
        }
        /* This card contains hyperlinks so the whole thing can't be clickable. */
        .card#gcp.new-flow {
          cursor: auto;
        }
        .card#gcp.new-flow .card-footer {
          cursor: pointer;
        }

        /* Amazon Web Services */
        .card#aws .tag {
          color: var(--aws-orange);
        }
        #aws .description ul {
          list-style-image: url('images/check_orange.svg');
        }
        :host(:dir(rtl)) #aws .description ul {
          list-style-image: url('images/check_orange_rtl.svg');
        }

        /* Other cloud providers */
        .card#manual-server .tag {
          color: var(--manual-server-green);
        }
        #manual-server .description ul {
          list-style-image: url('images/check_green.svg');
        }
        :host(:dir(rtl)) #manual-server .description ul {
          list-style-image: url('images/check_green_rtl.svg');
        }
      `,
    ];
  }

  render() {
    return html`
      <outline-step-view>
        <span slot="step-title">${this.localize('setup-title')}</span>
        <span slot="step-description"
          >${this.localize('setup-description')}</span
        >

        <div class="container">
          ${this.renderDigitalOceanCard()}
          ${this.showNewGcpFlow
            ? this.renderGcpCard()
            : this.renderGcpLegacyCard()}
          ${this.renderAwsCard()} ${this.renderManualCard()}
        </div>
      </outline-step-view>
    `;
  }

  private renderDigitalOceanCard() {
    const isConnected = Boolean(this.digitalOceanAccountName);
    return html`
      <div
        id="digital-ocean"
        class="card"
        @click=${this.connectToDigitalOceanTapped}
      >
        <div class="card-header">
          ${isConnected
            ? html`<div class="email">${this.digitalOceanAccountName}</div>`
            : html`<div class="tag">
                ${this.localize('setup-recommended')}
              </div>`}
          <img src="images/do_white_logo.svg" />
        </div>
        <div class="card-title">DigitalOcean</div>
        <div class="card-body">
          <div class="description">
            ${isConnected
              ? html`<p>${this.localize('setup-do-create')}</p>`
              : html`<ul>
                  <li>${this.localize('setup-do-easiest')}</li>
                  <li>${this.localize('setup-do-cost')}</li>
                  <li>${this.localize('setup-do-data')}</li>
                  <li>${this.localize('setup-cancel')}</li>
                </ul>`}
          </div>
        </div>
        <div class="card-footer">
          <md-text-button class="fullwidth"
            >${this.localize(
              isConnected ? 'setup-create' : 'setup-action'
            )}</md-text-button
          >
        </div>
      </div>
    `;
  }

  private renderGcpCard() {
    const isConnected = Boolean(this.gcpAccountName);
    return html`
      <div id="gcp" class="card new-flow">
        <div class="card-header">
          ${isConnected
            ? html`<div class="email">${this.gcpAccountName}</div>`
            : html`<div class="tag">
                ${this.localize('setup-recommended')}
              </div>`}
          <img src="images/gcp-logo.svg" />
        </div>
        <div class="card-title">Google Cloud Platform</div>
        <div class="card-body">
          <div class="description">
            ${isConnected
              ? html`<p>${this.localize('setup-gcp-create')}</p>`
              : html`<ul>
                  <li>${this.localize('setup-gcp-easy')}</li>
                  <li>
                    ${unsafeHTML(
                      this.localize(
                        'setup-gcp-free-tier',
                        'openLinkFreeTier',
                        OPEN_LINK_FREE_TIER,
                        'openLinkIpPrice',
                        OPEN_LINK_IP_PRICE,
                        'closeLink',
                        CLOSE_LINK
                      )
                    )}
                  </li>
                  <li>
                    ${unsafeHTML(
                      this.localize(
                        'setup-gcp-free-trial',
                        'openLinkFreeTrial',
                        OPEN_LINK_FREE_TRIAL,
                        'closeLink',
                        CLOSE_LINK
                      )
                    )}
                  </li>
                  <li>${this.localize('setup-cancel')}</li>
                </ul>`}
          </div>
        </div>
        <div class="card-footer" @click=${this.setUpGcpTapped}>
          <md-text-button class="fullwidth"
            >${this.localize(
              isConnected ? 'setup-create' : 'setup-action'
            )}</md-text-button
          >
        </div>
      </div>
    `;
  }

  // TODO: Delete this card once we have full confidence in the new GCP flow.
  private renderGcpLegacyCard() {
    return html`
      <div id="gcp" class="card" @click=${this.setUpGcpAdvancedTapped}>
        <div class="card-header">
          <div class="tag">${this.localize('setup-advanced')}</div>
          <img src="images/gcp-logo.svg" />
        </div>
        <div class="card-title">Google Cloud Platform</div>
        <div class="card-body">
          <div class="description">
            <ul>
              <li>${this.localize('setup-step-by-step')}</li>
              <li>${this.localize('setup-firewall-instructions')}</li>
              <li>${this.localize('setup-simple-commands')}</li>
            </ul>
          </div>
        </div>
        <div class="card-footer">
          <md-text-button class="fullwidth"
            >${this.localize('setup-action')}</md-text-button
          >
        </div>
      </div>
    `;
  }

  private renderAwsCard() {
    return html`
      <div id="aws" class="card" @click=${this.setUpAwsTapped}>
        <div class="card-header">
          <div class="tag">${this.localize('setup-advanced')}</div>
          <img src="images/aws-logo.svg" />
        </div>
        <div class="card-title">Amazon Lightsail</div>
        <div class="card-body">
          <div class="description">
            <ul>
              <li>${this.localize('setup-step-by-step')}</li>
              <li>${this.localize('setup-firewall-instructions')}</li>
              <li>${this.localize('setup-simple-commands')}</li>
            </ul>
          </div>
        </div>
        <div class="card-footer">
          <md-text-button class="fullwidth"
            >${this.localize('setup-action')}</md-text-button
          >
        </div>
      </div>
    `;
  }

  private renderManualCard() {
    return html`
      <div
        id="manual-server"
        class="card"
        @click=${this.setUpGenericCloudProviderTapped}
      >
        <div class="card-header">
          <div class="tag">${this.localize('setup-advanced')}</div>
          <img src="images/cloud.svg" />
        </div>
        <div class="card-title">${this.localize('setup-anywhere')}</div>
        <div class="card-body">
          <div class="description">
            <ul>
              <li>${this.localize('setup-tested')}</li>
              <li>${this.localize('setup-simple-commands')}</li>
            </ul>
          </div>
        </div>
        <div class="card-footer">
          <md-text-button class="fullwidth"
            >${this.localize('setup-action')}</md-text-button
          >
        </div>
      </div>
    `;
  }

  private get showNewGcpFlow() {
    return outline.gcpAuthEnabled || Boolean(this.gcpAccountName);
  }

  private fire(eventName: string) {
    this.dispatchEvent(
      new CustomEvent(eventName, {bubbles: true, composed: true})
    );
  }

  private connectToDigitalOceanTapped() {
    if (this.digitalOceanAccountName) {
      this.fire('CreateDigitalOceanServerRequested');
    } else {
      this.fire('ConnectDigitalOceanAccountRequested');
    }
  }

  private setUpGenericCloudProviderTapped() {
    this.fire('SetUpGenericCloudProviderRequested');
  }

  private setUpAwsTapped() {
    this.fire('SetUpAwsRequested');
  }

  private setUpGcpTapped() {
    if (this.gcpAccountName) {
      this.fire('CreateGcpServerRequested');
    } else {
      this.fire('ConnectGcpAccountRequested');
    }
  }

  private setUpGcpAdvancedTapped() {
    this.fire('SetUpGcpRequested');
  }
}

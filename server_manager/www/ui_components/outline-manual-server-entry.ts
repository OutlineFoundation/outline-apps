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

import '@material/web/button/filled-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/icon/icon.js';
import '@material/web/progress/linear-progress.js';

import './outline-cloud-instructions-view';
import './outline-step-view';
import './style.css';

import {css, html, LitElement, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

const SERVER_CONFIG_PLACEHOLDER =
  '{"apiUrl":"https://xxx.xxx.xxx.xxx:xxxxx/xxxxxxxxxxxxxxxxxxxxxx","certSha256":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}';

const CLOSE_LINK = '<md-icon>open_in_new</md-icon></a>';

type CloudProvider = 'generic' | 'aws' | 'gcp';

/**
 * Walks the user through installing Outline on a server they manage. Fires `ManualServerEdited`
 * and `ManualServerEntered` with the server configuration typed by the user,
 * `ManualServerEntryCancelled`, and `ConnectGcpAccountRequested`.
 */
@customElement('outline-manual-server-entry')
export class OutlineManualServerEntry extends LitElement {
  @property({type: Boolean}) showConnection = false;
  @property({type: String}) cloudProvider: CloudProvider = 'generic';
  @property({type: Boolean}) enableDoneButton = false;
  @property({attribute: false}) localize: Localizer;

  @state() private showGcpInstructions = false;
  @state() private showAwsInstructions = false;

  @query('#serverConfig') private serverConfig: HTMLTextAreaElement;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        :host {
          text-align: center;
        }
        .card {
          color: var(--light-gray);
          margin: 24px 0;
          text-align: start;
        }
        .section {
          padding: 24px 12px;
          background: var(--background-contrast-color);
          border-radius: 2px;
        }
        .section:not(:first-child) {
          margin-top: 8px;
        }
        .section-header {
          padding: 0 6px 0;
          display: flex;
        }
        .instructions {
          font-size: 16px;
          line-height: 26px;
          margin-inline-start: 16px;
          flex: 2;
        }
        .stepcircle {
          height: 26px;
          width: 26px;
          font-size: 14px;
          border-radius: 50%;
          float: inline-start;
          vertical-align: middle;
          color: #000;
          background-color: #fff;
          margin: auto;
          text-align: center;
          line-height: 26px;
        }
        .drop-down,
        .drop-down md-icon {
          color: #fff;
        }
        .drop-down > * {
          vertical-align: middle;
        }
        .drop-down span {
          margin: 0 6px;
        }
        .drop-down:hover {
          cursor: pointer;
        }
        /* This element surrounds the copy and paste elements. */
        .section-content {
          margin-block: 24px 0;
          margin-inline: 48px 12px;
          padding: 24px;
          background-color: #eceff1;
          border-radius: 4px;
        }
        .section-content-instructions {
          margin: 24px 12px;
        }
        .section-content-instructions li {
          margin-bottom: 24px;
        }
        .section-content-instructions a {
          color: #00bfa5;
        }
        .section-content-instructions md-icon {
          --md-icon-size: 16px;
          color: #00bfa5;
          margin-inline-start: 4px;
          vertical-align: middle;
        }
        #gcp-tag {
          font-weight: 500;
          letter-spacing: 0.05em;
          font-size: 10px;
          margin-bottom: 8px;
          text-transform: uppercase;
          color: var(--light-gray);
        }
        #gcp-new-flow-promo {
          padding: 24px;
          border: 1px solid var(--border-color);
          cursor: pointer;
          font-size: 16px;
          margin-top: unset;
        }
        /* The command and the server configuration are always left-to-right. */
        #command,
        #serverConfig {
          color: var(--dark-gray);
          direction: ltr;
          font-family: RobotoMono-Regular, monospace;
          font-size: 14px;
          line-height: 24px;
          text-align: left;
          word-break: break-all;
        }
        #serverConfig {
          background: transparent;
          border: none;
          box-sizing: border-box;
          display: block;
          outline: none;
          padding: 0;
          resize: none;
          width: 100%;
        }
        #button-row {
          display: flex;
          justify-content: space-between;
          padding-block: 0 24px;
          padding-inline: 60px 24px;
          background-color: var(--background-contrast-color);
        }
        #button-row md-outlined-button,
        #button-row md-filled-button {
          width: 45%;
        }
        #cancelButton {
          --md-sys-color-primary: var(--light-gray);
          --md-outlined-button-outline-color: var(--border-color);
        }
        #doneButton {
          --md-sys-color-primary: var(--primary-green);
          --md-sys-color-on-primary: var(--light-gray);
          --md-filled-button-disabled-container-color: var(--border-color);
          --md-filled-button-disabled-container-opacity: 1;
          --md-outlined-button-disabled-label-text-color: var(--medium-gray);
          --md-outlined-button-disabled-label-text-opacity: 1;
          --md-filled-button-disabled-label-text-color: var(--medium-gray);
          --md-filled-button-disabled-label-text-opacity: 1;
        }
        #aws-logo {
          vertical-align: top;
        }
      `,
    ];
  }

  render() {
    const isGcp = this.cloudProvider === 'gcp';
    const isAws = this.cloudProvider === 'aws';
    const installScriptStepNumber = this.cloudProvider === 'generic' ? 1 : 2;
    return html`
      <outline-step-view>
        <span slot="step-title">${this.localize('manual-server-title')}</span>
        <span slot="step-description">${this.serverDescription}</span>

        <div class="card">
          ${isGcp ? this.renderGcpInstructions() : nothing}
          ${isAws ? this.renderAwsInstructions() : nothing}
          <!-- Install command -->
          <div class="section">
            <div class="section-header">
              <!-- TODO(alalama): localize numbers  -->
              <span class="stepcircle">${installScriptStepNumber}</span>
              <div class="instructions">
                ${this.localize('manual-server-install-run')}
              </div>
            </div>
            <div class="section-content">
              <div id="command">
                sudo bash -c "$(wget -qO-
                https://raw.githubusercontent.com/OutlineFoundation/outline-apps/master/server_manager/install_scripts/install_server.sh)"
              </div>
            </div>
          </div>
          <!-- Paste input -->
          <div class="section">
            <div class="section-header">
              <span class="stepcircle">${installScriptStepNumber + 1}</span>
              <div class="instructions">
                ${this.localize('manual-server-install-paste')}
              </div>
            </div>
            <div class="section-content">
              <textarea
                id="serverConfig"
                placeholder=${SERVER_CONFIG_PLACEHOLDER}
                rows="4"
                spellcheck="false"
                @input=${this.onServerConfigChanged}
              ></textarea>
            </div>
          </div>
          <div id="button-row">
            <md-outlined-button id="cancelButton" @click=${this.cancelTapped}
              >${this.localize('cancel')}</md-outlined-button
            >
            <md-filled-button
              id="doneButton"
              ?disabled=${!this.enableDoneButton}
              @click=${this.doneTapped}
              >${this.localize('done')}</md-filled-button
            >
          </div>
          <md-linear-progress
            indeterminate
            ?hidden=${!this.showConnection}
          ></md-linear-progress>
        </div>
      </outline-step-view>
    `;
  }

  private renderGcpInstructions() {
    return html`
      <div
        id="gcp-new-flow-promo"
        class="section-content-instructions"
        @click=${this.gcpNewFlowTapped}
      >
        <div id="gcp-tag">${this.localize('experimental')}</div>
        <a>${this.localize('setup-gcp-promo')}<md-icon>open_in_new</md-icon></a>
      </div>
      <div class="section">
        <div class="section-header">
          <span class="stepcircle">1</span>
          <div class="instructions">${this.localize('gcp-create-server')}</div>
          <div
            class="drop-down"
            @click=${() => {
              this.showGcpInstructions = !this.showGcpInstructions;
            }}
          >
            <img src="images/gcp-logo.svg" />
            <span>${this.localize('manual-server-instructions')}</span>
            <md-icon
              >${this.showGcpInstructions
                ? 'arrow_drop_up'
                : 'arrow_drop_down'}</md-icon
            >
          </div>
        </div>
        <div ?hidden=${!this.showGcpInstructions}>
          <div class="section-content-instructions">
            <outline-cloud-instructions-view
              .heading=${this.localize('gcp-create-project')}
              thumbnail-path="images/gcp-create-project-thumbnail.webp"
              image-path="images/gcp-create-project-screenshot.webp"
              .localize=${this.localize}
            >
              <ol>
                <li>
                  ${this.localizeLink(
                    'gcp-create-new-project',
                    'https://console.cloud.google.com/projectcreate'
                  )}
                </li>
                <li>${this.localize('gcp-name-your-project')}</li>
                <li>${this.localize('gcp-click-create')}</li>
              </ol>
            </outline-cloud-instructions-view>
          </div>
          <div class="section-content-instructions">
            <outline-cloud-instructions-view
              .heading=${this.localize('manual-server-create-firewall')}
              thumbnail-path="images/gcp-thumbnail-1.webp"
              image-path="images/gcp-screenshot-1.webp"
              .localize=${this.localize}
            >
              <ol>
                <li>
                  ${this.localizeLink(
                    'gcp-firewall-create-0',
                    'https://console.cloud.google.com/networking/firewalls/add'
                  )}
                </li>
                <li>${this.localize('gcp-firewall-create-1')}</li>
                <li>${this.localize('gcp-firewall-create-2')}</li>
                <li>${this.localize('gcp-firewall-create-3')}</li>
                <li>${this.localize('gcp-firewall-create-4')}</li>
                <li>${this.localize('gcp-click-create')}</li>
              </ol>
            </outline-cloud-instructions-view>
          </div>
          <div class="section-content-instructions">
            <outline-cloud-instructions-view
              .heading=${this.localize('gcp-create-vm')}
              thumbnail-path="images/gcp-create-instance-thumbnail.webp"
              image-path="images/gcp-create-instance-screenshot.webp"
              .localize=${this.localize}
            >
              <ol>
                <li>
                  ${this.localizeLink(
                    'gcp-create-new-vm',
                    'https://console.cloud.google.com/compute/instancesAdd'
                  )}
                </li>
                <li>${this.localize('gcp-type-outline-server')}</li>
                <li>${this.localize('gcp-select-region')}</li>
                <li>${this.localize('gcp-select-machine-type')}</li>
                <li>${this.localize('gcp-select-networking')}</li>
                <li>${this.localize('gcp-type-network-tag')}</li>
                <li>${this.localize('gcp-click-create')}</li>
              </ol>
            </outline-cloud-instructions-view>
          </div>
        </div>
      </div>
    `;
  }

  private renderAwsInstructions() {
    return html`
      <div class="section">
        <div class="section-header">
          <span class="stepcircle">1</span>
          <div class="instructions">
            ${this.localize('manual-server-firewall')}
          </div>
          <div
            class="drop-down"
            @click=${() => {
              this.showAwsInstructions = !this.showAwsInstructions;
            }}
          >
            <img id="aws-logo" src="images/aws-logo.svg" />
            <span>${this.localize('manual-server-instructions')}</span>
            <md-icon
              >${this.showAwsInstructions
                ? 'arrow_drop_up'
                : 'arrow_drop_down'}</md-icon
            >
          </div>
        </div>
        <div ?hidden=${!this.showAwsInstructions}>
          <div class="section-content-instructions">
            <outline-cloud-instructions-view
              .heading=${this.localize('manual-server-create-group')}
              thumbnail-path="images/aws-lightsail-thumbnail.webp"
              image-path="images/aws-lightsail-setup.webp"
              .localize=${this.localize}
            >
              <ol>
                <li>
                  ${this.localizeLink(
                    'aws-lightsail-firewall-0',
                    'https://lightsail.aws.amazon.com'
                  )}
                </li>
                <li>${this.localize('aws-lightsail-firewall-1')}</li>
                <li>${this.localize('aws-lightsail-firewall-2')}</li>
                <li>${this.localize('aws-lightsail-firewall-3')}</li>
                <li>${this.localize('aws-lightsail-firewall-4')}</li>
                <li>${this.localize('aws-lightsail-firewall-5')}</li>
                <li>${this.localize('aws-lightsail-firewall-6')}</li>
                <li>${this.localize('aws-lightsail-firewall-7')}</li>
              </ol>
            </outline-cloud-instructions-view>
          </div>
        </div>
      </div>
    `;
  }

  /** Localizes a message whose `openLink` and `closeLink` placeholders wrap a link to `url`. */
  private localizeLink(messageId: string, url: string) {
    return unsafeHTML(
      this.localize(
        messageId,
        'openLink',
        `<a href=${url}>`,
        'closeLink',
        CLOSE_LINK
      )
    );
  }

  private get serverDescription() {
    switch (this.cloudProvider) {
      case 'aws':
        return this.localize(
          'manual-server-description',
          'cloudProvider',
          'Amazon Web Services'
        );
      case 'gcp':
        return this.localize(
          'manual-server-description',
          'cloudProvider',
          'Google Cloud Platform'
        );
      default:
        return this.localize('manual-server-description-generic');
    }
  }

  private fire(eventName: string, detail?: object) {
    this.dispatchEvent(
      new CustomEvent(eventName, {bubbles: true, composed: true, detail})
    );
  }

  private doneTapped() {
    this.showConnection = true;
    this.fire('ManualServerEntered', {userInput: this.serverConfig.value});
  }

  cancelTapped() {
    this.fire('ManualServerEntryCancelled');
  }

  private gcpNewFlowTapped() {
    this.fire('ConnectGcpAccountRequested');
  }

  clear() {
    this.showConnection = false;
    this.showGcpInstructions = false;
    this.showAwsInstructions = false;
    if (this.serverConfig) {
      this.serverConfig.value = '';
      this.onServerConfigChanged();
    }
  }

  private onServerConfigChanged() {
    this.fire('ManualServerEdited', {userInput: this.serverConfig.value});
  }
}

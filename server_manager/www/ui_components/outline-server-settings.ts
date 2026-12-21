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

import '@material/web/checkbox/checkbox.js';
import '@material/web/icon/icon.js';
import '@material/web/select/filled-select.js';
import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';
import '@material/web/textfield/filled-text-field.js';

import type {MdCheckbox} from '@material/web/checkbox/checkbox.js';
import type {MdFilledSelect} from '@material/web/select/filled-select.js';
import type {MdFilledTextField} from '@material/web/textfield/filled-text-field.js';
import './if_messages';
import './outline-validated-input';

import {css, html, LitElement, nothing} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {DisplayCloudId, getCloudName, getCloudIcon} from './cloud-assets';
import {COMMON_STYLES} from './cloud-install-styles';
import {restrictInputCharacters} from './input_filter';
import {SERVER_SETTINGS_INPUT_STYLES} from './outline-server-settings-styles';
import type {CloudLocation} from '../../model/location';
import {DisplayDataAmount, formatBytesParts} from '../data_formatting';
import type {Localizer} from '../localization';
import {getShortName} from '../location_formatting';

const DATA_COLLECTION_OPEN_LINK =
  '<a href=https://getoutline.org/policies/data-collection>';

/**
 * Displays and edits the settings of a server. Fires `ServerRenameRequested`,
 * `SetDefaultDataLimitRequested`, `RemoveDefaultDataLimitRequested`, `EnableMetricsRequested`,
 * `DisableMetricsRequested`, `ChangePortForNewAccessKeysRequested` and
 * `ChangeHostnameForAccessKeysRequested` when the user changes a setting, and
 * `DefaultDataLimitEnabledChanged` when they turn the default data limit on or off.
 */
@customElement('outline-server-settings')
export class OutlineServerSettings extends LitElement {
  @property({type: String}) serverName: string;
  @property({type: Boolean}) metricsEnabled = false;
  @property({type: String}) metricsId: string = null;
  @property({type: String}) serverHostname: string = null;
  @property({type: String}) serverManagementApiUrl: string = null;
  @property({type: Number}) serverPortForNewAccessKeys: number = null;
  @property({type: String}) serverVersion: string = null;
  @property({type: Boolean}) isAccessKeyPortEditable = false;
  @property({type: Boolean}) isDefaultDataLimitEnabled = false;
  @property({attribute: false}) defaultDataLimit: DisplayDataAmount = null;
  /** Whether the server supports default data limits. */
  @property({type: Boolean}) supportsDefaultDataLimit = false;
  @property({type: Boolean}) showFeatureMetricsDisclaimer = false;
  @property({type: Boolean}) isHostnameEditable = true;
  @property({attribute: false}) serverCreationDate = new Date(0);
  @property({attribute: false}) cloudLocation: CloudLocation = null;
  @property({type: String}) cloudId: DisplayCloudId = null;
  @property({type: String}) serverMonthlyCost: string = null;
  @property({type: String}) serverMonthlyTransferLimit: string = null;
  @property({type: String}) language = 'en';
  @property({attribute: false}) localize: Localizer;
  @property({type: Boolean}) shouldShowExperiments = false;

  @query('#serverNameInput') private serverNameInput: MdFilledTextField;
  @query('#defaultDataLimitInput')
  private defaultDataLimitInput: MdFilledTextField;
  @query('#defaultDataLimitUnits')
  private defaultDataLimitUnits: MdFilledSelect;

  private initialName: string;

  static get styles() {
    return [
      COMMON_STYLES,
      SERVER_SETTINGS_INPUT_STYLES,
      css`
        .content {
          flex-grow: 1;
        }
        .setting {
          padding: 24px;
          align-items: flex-start;
        }
        .setting:not(:first-child) {
          margin-top: 8px;
        }
        .setting-icon,
        img.setting-icon {
          margin-inline-end: 24px;
          color: #fff;
          opacity: 0.87;
          filter: grayscale(100%);
        }
        svg.setting-icon {
          fill: currentColor;
          flex-shrink: 0;
          height: 24px;
          width: 24px;
        }
        .setting > div {
          width: 100%;
        }
        .setting h3 {
          margin: 0 0 16px 0;
          padding: 0;
          color: #fff;
          font-size: 16px;
          width: 100%;
        }
        .setting p {
          margin-bottom: 12px;
          width: 60%;
          color: var(--medium-gray);
        }
        #experiments p {
          width: 80%;
        }
        #experiments .sub-section p {
          width: 100%;
        }
        .sub-section {
          background: var(--border-color);
          padding: 16px;
          margin: 24px 0;
          display: flex;
          align-items: center;
          border-radius: 2px;
        }
        .sub-section md-icon {
          margin-inline-end: 16px;
        }
        .selection-container {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }
        .selection-container > .content {
          flex: 4;
        }
        .selection-container > md-filled-select,
        .selection-container > md-outlined-select {
          flex: 1;
          max-width: 150px;
        }
        .read-only-setting {
          margin-bottom: 22px;
          max-width: 545px;
        }
        .read-only-setting .label {
          color: var(--medium-gray);
          font-size: 12px;
          line-height: 20px;
        }
        .read-only-setting .value {
          color: #fff;
          font-size: 16px;
          line-height: 24px;
          overflow-wrap: anywhere;
        }
        .data-limits-input {
          display: flex;
          align-items: flex-start;
          gap: 8px;
        }
        .data-limits-input md-filled-text-field {
          width: 136px;
        }
        .data-limits-input md-filled-select,
        .data-limits-input md-outlined-select {
          width: 100px;
        }
        .data-limits-disclaimer {
          margin: 0 0 8px 0;
        }
        .data-limits-disclaimer p {
          width: 100%;
        }
        .detail {
          margin-top: 0px;
          font-size: 12px;
        }
        .management-api-documentation-link {
          align-items: center;
          color: var(--primary-green);
          display: flex;
          gap: 0.25rem;
          margin-bottom: 1rem;
          margin-top: -1rem;
        }
        #serverNameInput {
          width: 60%;
        }
        md-filled-select,
        md-outlined-select {
          --md-filled-select-text-field-container-color: transparent;
          --md-sys-color-on-surface: var(--medium-gray);
          --md-sys-color-on-surface-variant: var(--medium-gray);
          --md-filled-select-text-field-hover-active-indicator-color: #fff;
          --md-outlined-select-text-field-outline-color: var(--medium-gray);
          --md-outlined-select-text-field-hover-outline-color: #fff;
          --md-filled-select-text-field-input-text-size: 14px;
          --md-outlined-select-text-field-input-text-size: 14px;
        }
        #data-limits-container .selection-container p {
          margin: 0 0 24px 0;
          width: 80%;
        }
        md-checkbox {
          --md-sys-color-primary: var(--primary-green);
          --md-sys-color-on-surface: var(--light-gray);
          --md-sys-color-on-surface-variant: var(--light-gray);
        }
        .selection-container.metrics {
          align-items: center;
          justify-content: flex-start;
        }
        .selection-container.metrics md-checkbox {
          margin-block: 0;
          margin-inline: 0 4px;
        }
        .selection-container.metrics h3 {
          margin: 0;
        }
      `,
    ];
  }

  render() {
    return html`
      <div class="container">
        <div class="content">
          ${this.cloudId ? this.renderCloudSection() : nothing}
          ${this.renderServerInfoSection()}
          ${this.supportsDefaultDataLimit
            ? this.renderDataLimitsSection()
            : nothing}
          ${this.shouldShowExperiments
            ? this.renderExperimentsSection()
            : nothing}
          ${this.renderMetricsSection()}
        </div>
      </div>
    `;
  }

  /** Renders a setting that can't be changed, unless it has no value. */
  private renderReadOnlySetting(labelMessageId: string, value: string) {
    if (!value) {
      return nothing;
    }
    return html`
      <div class="read-only-setting">
        <div class="label">${this.localize(labelMessageId)}</div>
        <div class="value">${value}</div>
      </div>
    `;
  }

  /** Managed server information */
  private renderCloudSection() {
    return html`
      <div class="setting card-section">
        <img class="setting-icon" src=${getCloudIcon(this.cloudId)} />
        <div>
          <h3>${getCloudName(this.cloudId)}</h3>
          ${this.renderReadOnlySetting(
            'settings-server-location',
            getShortName(this.cloudLocation, this.localize)
          )}
          ${this.renderReadOnlySetting(
            'settings-server-cost',
            this.serverMonthlyCost
          )}
          ${this.renderReadOnlySetting(
            'settings-transfer-limit',
            this.serverMonthlyTransferLimit
          )}
        </div>
      </div>
    `;
  }

  private renderServerInfoSection() {
    return html`
      <div class="setting card-section">
        <svg class="setting-icon" viewBox="0 0 24 24">
          <polygon
            points="11.7,5.5 15.6,7.8 15.6,14.1 11.7,16.4 11.7,18.8 11.7,21 19.6,16.4 19.6,5.5 11.7,1 11.7,3.4"
          />
          <polygon
            points="8.9,17.2 4.1,14.4 4.1,7.5 8.9,4.7 8.9,5.8 5.1,8.1 5.1,13.9 8.9,16.1"
          />
          <polygon
            points="8.9,21.7 0.2,16.7 0.2,5.2 8.9,0.1 8.9,1.3 1.1,5.8 1.2,16.2 8.9,20.6"
          />
        </svg>
        <div>
          <h3>${this.localize('settings-server-info')}</h3>
          <!-- TODO: consider making this an outline-validated-input -->
          <md-filled-text-field
            id="serverNameInput"
            class="server-name"
            .value=${this.serverName ?? ''}
            label=${this.localize('settings-server-name')}
            maxLength="100"
            @input=${this.handleNameInput}
            @keydown=${this.handleNameInputKeyDown}
            @blur=${this.handleNameInputBlur}
          ></md-filled-text-field>
          <p class="detail">${this.localize('settings-server-rename')}</p>
          <outline-validated-input
            .editable=${this.isAccessKeyPortEditable}
            .visible=${Boolean(this.serverPortForNewAccessKeys)}
            .label=${this.localize('settings-access-key-port')}
            allowedPattern="[0-9]"
            maxLength="5"
            .value=${this.serverPortForNewAccessKeys}
            .clientSideValidator=${this.validatePort}
            event="ChangePortForNewAccessKeysRequested"
            .localize=${this.localize}
          ></outline-validated-input>
          <outline-validated-input
            .editable=${this.isHostnameEditable}
            .visible=${Boolean(this.serverHostname)}
            .label=${this.localize('settings-server-hostname')}
            maxLength="253"
            .value=${this.serverHostname}
            event="ChangeHostnameForAccessKeysRequested"
            .localize=${this.localize}
          ></outline-validated-input>
          ${this.renderReadOnlySetting(
            'settings-server-api-url',
            this.serverManagementApiUrl
          )}
          <if-messages
            message-ids="management-api-documentation"
            .localize=${this.localize}
          >
            <a
              class="management-api-documentation-link"
              href="https://github.com/OutlineFoundation/outline-server/tree/master/src/shadowbox#access-keys-management-api"
            >
              <span>${this.localize('management-api-documentation')}</span>
              <md-icon>open_in_new</md-icon>
            </a>
          </if-messages>
          ${this.renderReadOnlySetting(
            'settings-server-creation',
            this.formatDate(this.serverCreationDate)
          )}
          ${this.renderReadOnlySetting('settings-server-id', this.metricsId)}
          ${this.renderReadOnlySetting(
            'settings-server-version',
            this.serverVersion
          )}
        </div>
      </div>
    `;
  }

  private renderDataLimitsSection() {
    return html`
      <div class="setting card-section">
        <md-icon class="setting-icon">perm_data_setting</md-icon>
        <div id="data-limits-container">
          <div class="selection-container">
            <div class="content">
              <h3>${this.localize('data-limits')}</h3>
              <p>${this.localize('data-limits-description')}</p>
            </div>
            <md-outlined-select
              menu-positioning="popover"
              .value=${this.isDefaultDataLimitEnabled ? 'enabled' : 'disabled'}
              @change=${this.defaultDataLimitEnabledChanged}
            >
              <md-select-option value="enabled"
                ><div slot="headline">
                  ${this.localize('enabled')}
                </div></md-select-option
              >
              <md-select-option value="disabled"
                ><div slot="headline">
                  ${this.localize('disabled')}
                </div></md-select-option
              >
            </md-outlined-select>
          </div>
          <div
            class="sub-section data-limits-disclaimer"
            ?hidden=${!this.showFeatureMetricsDisclaimer}
          >
            <md-icon>error_outline</md-icon>
            <p>
              ${unsafeHTML(
                this.localize(
                  'data-limits-disclaimer',
                  'openLink',
                  DATA_COLLECTION_OPEN_LINK,
                  'closeLink',
                  '</a>'
                )
              )}
            </p>
          </div>
          <div
            class="data-limits-input"
            ?hidden=${!this.isDefaultDataLimitEnabled}
          >
            <md-filled-text-field
              id="defaultDataLimitInput"
              .value=${String(this.defaultDataLimit?.value ?? '')}
              label=${this.localize('data-limit-per-key')}
              required
              maxLength="9"
              @beforeinput=${restrictInputCharacters(/[0-9]/)}
              @keydown=${this.handleDefaultDataLimitInputKeyDown}
              @blur=${this.requestSetDefaultDataLimit}
            ></md-filled-text-field>
            <md-filled-select
              id="defaultDataLimitUnits"
              menu-positioning="popover"
              .value=${this.defaultDataLimit?.unit ?? 'GB'}
              @change=${this.defaultDataLimitUnitChanged}
            >
              <md-select-option value="MB"
                ><div slot="headline">
                  ${this.getInternationalizedUnit(1000000)}
                </div></md-select-option
              >
              <md-select-option value="GB"
                ><div slot="headline">
                  ${this.getInternationalizedUnit(1000000000)}
                </div></md-select-option
              >
            </md-filled-select>
          </div>
        </div>
      </div>
    `;
  }

  private renderExperimentsSection() {
    return html`
      <div id="experiments" class="setting card-section">
        <md-icon class="setting-icon">build</md-icon>
        <div>
          <h3>${this.localize('experiments')}</h3>
          <p>${this.localize('experiments-description')}</p>
          <div class="sub-section">
            <md-icon>error_outline</md-icon>
            <p>
              ${unsafeHTML(
                this.localize(
                  'experiments-disclaimer',
                  'openLink',
                  DATA_COLLECTION_OPEN_LINK,
                  'closeLink',
                  '</a>'
                )
              )}
            </p>
          </div>
        </div>
      </div>
    `;
  }

  /** Metrics controls */
  private renderMetricsSection() {
    return html`
      <div class="setting card-section">
        <md-icon class="setting-icon">insert_chart</md-icon>
        <div>
          <div class="selection-container metrics">
            <md-checkbox
              .checked=${this.metricsEnabled}
              @change=${this.metricsEnabledChanged}
            ></md-checkbox>
            <h3>${this.localize('settings-metrics-header')}</h3>
          </div>
          <p>
            ${unsafeHTML(
              this.localize(
                'metrics-description',
                'openLink',
                DATA_COLLECTION_OPEN_LINK,
                'closeLink',
                '</a>'
              )
            )}
          </p>
        </div>
      </div>
    `;
  }

  private fire(eventName: string, detail?: object) {
    this.dispatchEvent(
      new CustomEvent(eventName, {bubbles: true, composed: true, detail})
    );
  }

  /** Sets the name to go back to if the user cancels renaming the server. */
  setServerName(name: string) {
    this.initialName = name;
  }

  private handleNameInput() {
    this.serverName = this.serverNameInput.value;
  }

  private handleNameInputKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.serverName = this.initialName;
      this.serverNameInput.value = this.initialName;
      this.serverNameInput.blur();
    } else if (event.key === 'Enter') {
      this.serverNameInput.blur();
    }
  }

  private handleNameInputBlur() {
    const newName = this.serverName;
    if (!newName) {
      this.serverName = this.initialName;
      this.serverNameInput.value = this.initialName;
      return;
    }
    // Fire signal if name has changed.
    if (newName !== this.initialName) {
      this.fire('ServerRenameRequested', {newName});
    }
  }

  private metricsEnabledChanged(event: Event) {
    this.metricsEnabled = (event.target as MdCheckbox).checked;
    this.fire(
      this.metricsEnabled ? 'EnableMetricsRequested' : 'DisableMetricsRequested'
    );
  }

  private defaultDataLimitEnabledChanged(event: Event) {
    const value = (event.target as MdFilledSelect).value;
    if (!value) {
      return;
    }
    const enableDataLimit = value === 'enabled';
    // Selecting the current item again changes nothing.
    if (this.isDefaultDataLimitEnabled === enableDataLimit) {
      return;
    }
    this.isDefaultDataLimitEnabled = enableDataLimit;
    // Not composed: this is only meant for the element that owns this one.
    this.dispatchEvent(
      new CustomEvent('DefaultDataLimitEnabledChanged', {
        detail: {value: enableDataLimit},
      })
    );
    if (enableDataLimit) {
      this.requestSetDefaultDataLimit();
    } else {
      this.fire('RemoveDefaultDataLimitRequested');
    }
  }

  private defaultDataLimitUnitChanged() {
    // Selecting the current item again changes nothing.
    if (this.defaultDataLimitUnits.value === this.defaultDataLimit?.unit) {
      return;
    }
    this.requestSetDefaultDataLimit();
  }

  private handleDefaultDataLimitInputKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      this.defaultDataLimitInput.value = String(
        this.defaultDataLimit?.value ?? ''
      );
      this.defaultDataLimitInput.blur();
    } else if (event.key === 'Enter') {
      this.defaultDataLimitInput.blur();
    }
  }

  private requestSetDefaultDataLimit() {
    const isValid = this.defaultDataLimitInput.checkValidity();
    this.defaultDataLimitInput.error = !isValid;
    if (!isValid) {
      return;
    }
    const value = Number(this.defaultDataLimitInput.value);
    const unit = this.defaultDataLimitUnits.value;
    this.fire('SetDefaultDataLimitRequested', {limit: {value, unit}});
  }

  private readonly validatePort = (value: string) => {
    const port = Number(value);
    const valid =
      !Number.isNaN(port) &&
      port >= 1 &&
      port <= 65535 &&
      Number.isInteger(port);
    return valid ? '' : this.localize('error-keys-port-bad-input');
  };

  private getInternationalizedUnit(bytesAmount: number) {
    return formatBytesParts(bytesAmount, this.language).unit;
  }

  private formatDate(date: Date) {
    return date?.toLocaleString(this.language, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }
}

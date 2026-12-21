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
import '@material/web/iconbutton/icon-button.js';
import '@material/web/menu/menu-item.js';
import '@material/web/menu/menu.js';
import '@material/web/progress/linear-progress.js';

import type {MdMenu} from '@material/web/menu/menu.js';

import './outline-help-bubble';
import './outline-progress-spinner';
import './outline-server-progress-step';
import './outline-server-settings';
import '../views/server_view/access_key_data_table';
import '../views/server_view/donate_banner';
import '../views/server_view/server_metrics_row/bandwidth';
import '../views/server_view/server_metrics_row/tunnel_time';

import {css, html, LitElement, nothing, PropertyValues} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {OutlineHelpBubble} from './outline-help-bubble';
import type {OutlineServerSettings} from './outline-server-settings';
import type {CloudLocation} from '../../model/location';
import * as formatting from '../data_formatting';
import type {Localizer} from '../localization';
import {getShortName} from '../location_formatting';
import {
  AccessKeyDataTableEvent,
  AccessKeyDataTableRow,
} from '../views/server_view/access_key_data_table';
import {DataTableSortDirection} from '../views/server_view/access_key_data_table/data_table';
import type {ServerMetricsData} from '../views/server_view/server_metrics_row';
import {ServerMetricsBandwidthLocation} from '../views/server_view/server_metrics_row/bandwidth';
import {ServerMetricsTunnelTimeLocation} from '../views/server_view/server_metrics_row/tunnel_time';

export const MY_CONNECTION_USER_ID = '0';

type ServerViewPage =
  | 'progressView'
  | 'connectingView'
  | 'unreachableView'
  | 'managementView';

type ServerViewTab = 'connections' | 'metrics' | 'settings';

// Makes an CustomEvent that bubbles up beyond the shadow root.
function makePublicEvent(eventName: string, detail?: object) {
  const params: CustomEventInit = {bubbles: true, composed: true};
  if (detail !== undefined) {
    params.detail = detail;
  }
  return new CustomEvent(eventName, params);
}

@customElement('outline-server-view')
export class ServerView extends LitElement {
  @property({attribute: false}) accessKeyData: AccessKeyDataTableRow[] = [];
  @property({attribute: false})
  accessKeyDataSortDirection: DataTableSortDirection;
  @property({type: String}) accessKeyDataSortColumnId: string;
  @property({type: String}) cloudId = '';
  @property({type: String}) donateUrl = '';
  @property({attribute: false}) cloudLocation: CloudLocation = null;
  @property({type: Number}) defaultDataLimitBytes: number = null;
  @property({attribute: false}) featureFlags = {serverMetricsTab: false};
  @property({type: Boolean}) hasAccessKeyData = false;
  @property({type: Boolean}) hasServerMetricsData = false;
  @property({type: Boolean}) hasNonAdminAccessKeys = false;
  @property({type: Number}) installProgress = 0;
  @property({type: Boolean}) isAccessKeyPortEditable = false;
  @property({type: Boolean}) isDefaultDataLimitEnabled = false;
  @property({type: Boolean}) isHostnameEditable = false;
  @property({type: Boolean}) isServerReachable = false;
  @property({type: String}) language = 'en';
  @property({attribute: false}) localize: Localizer = null;
  @property({type: Boolean}) metricsEnabled = false;
  @property({type: String}) metricsId = '';
  @property({type: Number}) monthlyCost = 0;
  @property({type: Number}) monthlyOutboundTransferBytes = 0;
  /** Callback for retrying to display an unreachable server. */
  @property({attribute: false}) retryDisplayingServer: () => void = null;
  @property({type: String}) selectedPage: ServerViewPage = 'managementView';
  @property({type: String}) selectedTab: ServerViewTab = 'connections';
  @property({attribute: false}) serverCreationDate = new Date(0);
  @property({type: String}) serverHostname = '';
  @property({type: String}) serverId = '';
  @property({type: String}) serverManagementApiUrl = '';
  @property({attribute: false})
  serverMetricsBandwidthLocations: ServerMetricsBandwidthLocation[];
  @property({attribute: false}) serverMetricsData: ServerMetricsData;
  @property({attribute: false})
  serverMetricsTunnelTimeLocations: ServerMetricsTunnelTimeLocation[];
  @property({type: String}) serverName = '';
  @property({type: Number}) serverPortForNewAccessKeys: number = null;
  @property({type: String}) serverVersion = '';
  @property({type: Boolean}) showDonateBanner = false;
  @property({type: Boolean}) showFeatureMetricsDisclaimer = false;
  /** Whether the server supports default data limits. */
  @property({type: Boolean}) supportsDefaultDataLimit = false;

  hasPerKeyDataLimitDialog = false;

  @query('#serverSettings') private serverSettings: OutlineServerSettings;
  @query('#overflowMenu') private overflowMenu: MdMenu;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        .container {
          display: flex;
          flex-direction: column;
          color: var(--light-gray);
        }
        #managementView,
        #connectingView,
        #unreachableView {
          padding: 24px;
        }
        .tabs-container {
          display: flex;
          flex-direction: row;
          border-bottom: 1px solid var(--border-color);
        }
        donate-banner {
          margin: 24px 0 0 0;
        }
        .tabs {
          display: flex;
        }
        .tab {
          background: none;
          border: none;
          border-bottom: 2px solid transparent;
          color: inherit;
          cursor: pointer;
          font: inherit;
          font-weight: 500;
          height: 48px;
          opacity: 0.8;
          outline: none;
          padding: 0 12px;
        }
        .tab:focus-visible {
          font-weight: 700;
        }
        .tab[aria-selected='true'] {
          border-bottom-color: var(--primary-green);
          opacity: 1;
        }
        .tab-panel {
          margin-top: 24px;
        }
        .server-header {
          display: flex;
          flex-direction: column;
          margin: 24px 0;
        }
        .server-name {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
        }
        .server-name h3 {
          font-size: 36px;
          font-weight: 400;
          color: #ffffff;
          flex: 11;
          margin: 0 0 6px 0;
        }
        .server-location {
          color: var(--medium-gray);
        }
        .unreachable-server {
          flex-direction: column;
          align-items: center;
          margin-top: 24px;
          padding: 72px 48px;
        }
        .unreachable-server p {
          line-height: 22px;
          max-width: 50ch;
          text-align: center;
          color: var(--medium-gray);
        }
        .unreachable-server .button-container {
          padding: 24px 0;
        }
        .unreachable-server md-text-button {
          --md-sys-color-primary: var(--medium-gray);
        }
        .unreachable-server md-text-button.try-again-btn {
          --md-sys-color-primary: var(--primary-green);
        }
        .connecting-server {
          flex-direction: column;
          align-items: center;
          margin-top: 24px;
          padding: 72px 48px;
        }
        .connecting-server p {
          margin-top: 24px;
          color: var(--medium-gray);
        }
        .server-img {
          width: 142px;
          height: 142px;
          margin: 24px;
        }
        .access-key-row {
          align-items: center;
          box-sizing: border-box;
          display: flex;
          justify-content: center;
          padding: 3rem;
        }
        .access-key-container {
          display: flex;
          flex: 4;
          align-items: center;
          gap: 1rem;
        }
        .overflow-menu {
          display: flex;
          flex: 1;
          justify-content: flex-end;
          padding: 0px;
          min-width: 40px;
          margin-inline-start: 8px;
          color: var(--medium-gray);
          position: relative;
        }
        .overflow-menu md-menu-item {
          --md-menu-item-label-text-size: 14px;
          white-space: nowrap;
        }
        .overflow-menu md-menu-item md-icon {
          --md-icon-size: 18px;
        }
        #addAccessKeyButton {
          --md-icon-button-state-layer-height: 40px;
          --md-icon-button-state-layer-width: 40px;
          background: var(--primary-green);
          color: #fff;
          border-radius: 50%;
        }
        .add-new-key {
          color: var(--primary-green);
          cursor: pointer;
        }
        outline-help-bubble {
          text-align: center;
        }
        outline-help-bubble h3 {
          padding-bottom: 0;
          font-weight: 500;
          line-height: 28px;
          font-size: 16px;
          margin: 0px 0px 12px 0px;
        }
        outline-help-bubble img {
          width: 76px;
          height: auto;
          margin: 12px 0px 24px 0px;
        }
        outline-help-bubble md-text-button {
          --md-sys-color-primary: var(--primary-green);
        }

        .metrics-panel {
          display: flex;
          flex-direction: column;
          gap: 1rem;
          margin-top: 1rem;
        }

        /* Mirror icons */
        :host(:dir(rtl)) md-icon,
        :host(:dir(rtl)) .access-key-icon {
          transform: scaleX(-1);
        }

        .privacy-statement-text {
          color: var(--medium-gray);
          font-style: italic;
        }

        .privacy-statement-link {
          color: var(--primary-green);
          cursor: pointer;
          font-weight: bold;
          text-decoration: underline;
        }

        .advanced-metrics-link {
          align-items: center;
          border-radius: 2px;
          border: 1px solid var(--border-color);
          cursor: pointer;
          display: inline-flex;
          gap: 2px;
          margin-bottom: 8px;
          padding: 8px 12px;
        }

        .advanced-metrics-link-icon {
          --md-icon-size: 16px;
        }

        .advanced-metrics-link-text {
          color: var(--medium-gray);
        }

        .connections-container {
          background: hsl(197, 13%, 22%);
        }

        .metrics-loading-container,
        .connections-loading-container {
          align-items: center;
          box-sizing: border-box;
          display: flex;
          justify-content: center;
          padding: 2rem;
          width: 100%;
        }

        .metrics-loading-container {
          background: hsl(197, 13%, 22%);
        }

        md-linear-progress {
          --md-sys-color-primary: hsla(0, 0%, 46%, 1);
          --md-linear-progress-track-color: var(--primary-green);
        }
      `,
    ];
  }

  constructor() {
    super();

    this.addEventListener(
      AccessKeyDataTableEvent.SORT,
      (event: CustomEvent) => {
        this.accessKeyDataSortDirection = event.detail.sortDirection;
        this.accessKeyDataSortColumnId = event.detail.columnId;
      }
    );

    this.addEventListener(
      AccessKeyDataTableEvent.DELETE_KEY,
      (event: CustomEvent) =>
        this.dispatchEvent(
          makePublicEvent('RemoveAccessKeyRequested', {
            accessKeyId: event.detail.id,
          })
        )
    );

    this.addEventListener(
      AccessKeyDataTableEvent.EDIT_KEY_NAME,
      (event: CustomEvent) => {
        this.dispatchEvent(
          makePublicEvent('RenameAccessKeyRequested', {
            accessKeyId: event.detail.id,
            newName: event.detail.name,
          })
        );
      }
    );

    this.addEventListener(
      AccessKeyDataTableEvent.EDIT_KEY_DATA_LIMIT,
      (event: CustomEvent) =>
        this.dispatchEvent(
          makePublicEvent('OpenPerKeyDataLimitDialogRequested', {
            keyId: event.detail.id,
            keyDataLimitBytes: event.detail.dataLimitBytes,
            keyName: event.detail.name,
            serverId: this.serverId,
            defaultDataLimitBytes: this.isDefaultDataLimitEnabled
              ? this.defaultDataLimitBytes
              : undefined,
          })
        )
    );

    this.addEventListener(
      AccessKeyDataTableEvent.SHARE_KEY,
      (event: CustomEvent) =>
        this.dispatchEvent(
          makePublicEvent('OpenShareDialogRequested', {
            accessKey: event.detail.accessUrl,
          })
        )
    );
  }

  render() {
    return html`
      <div class="container">
        <outline-server-progress-step
          id="progressView"
          ?hidden=${this.selectedPage !== 'progressView'}
          .serverName=${this.serverName}
          .localize=${this.localize}
          .progress=${this.installProgress}
        ></outline-server-progress-step>
        <div
          id="connectingView"
          ?hidden=${this.selectedPage !== 'connectingView'}
        >
          ${this.renderConnectingView()}
        </div>
        <div
          id="unreachableView"
          ?hidden=${this.selectedPage !== 'unreachableView'}
        >
          ${this.renderUnreachableView()}
        </div>
        <div
          id="managementView"
          ?hidden=${this.selectedPage !== 'managementView'}
        >
          ${this.renderManagementView()}
        </div>
      </div>

      <outline-help-bubble
        id="getConnectedHelpBubble"
        vertical-align="bottom"
        horizontal-align="right"
      >
        <img src="images/connect-tip-2x.png" />
        <h3>${this.localize('server-help-connection-title')}</h3>
        <p>${this.localize('server-help-connection-description')}</p>
        <md-text-button @click=${this.closeGetConnectedHelpBubble}
          >${this.localize('server-help-connection-ok')}</md-text-button
        >
      </outline-help-bubble>
      <outline-help-bubble
        id="addAccessKeyHelpBubble"
        vertical-align="bottom"
        horizontal-align="left"
      >
        <img src="images/key-tip-2x.png" />
        <h3>${this.localize('server-help-access-key-title')}</h3>
        <p>${this.localize('server-help-access-key-description')}</p>
        <md-text-button @click=${this.closeAddAccessKeyHelpBubble}
          >${this.localize('server-help-access-key-next')}</md-text-button
        >
      </outline-help-bubble>
      <outline-help-bubble
        id="dataLimitsHelpBubble"
        vertical-align="top"
        horizontal-align="right"
      >
        <h3>${this.localize('data-limits-dialog-title')}</h3>
        <p>${this.localize('data-limits-dialog-text')}</p>
        <md-text-button @click=${this.closeDataLimitsHelpBubble}
          >${this.localize('ok')}</md-text-button
        >
      </outline-help-bubble>
    `;
  }

  private renderConnectingView() {
    return html`
      <div class="server-header">
        <div class="server-name">
          <h3>${this.serverName}</h3>
        </div>
      </div>
      <div class="card-section connecting-server">
        <outline-progress-spinner></outline-progress-spinner>
        <p>${this.localize('server-connecting')}</p>
      </div>
    `;
  }

  private renderUnreachableView() {
    return html`
      <div class="server-header">
        <div class="server-name">
          <h3>${this.serverName}</h3>
        </div>
      </div>
      <div class="card-section unreachable-server">
        <img class="server-img" src="images/server-unreachable.png" />
        <h3>${this.localize('server-unreachable')}</h3>
        <p></p>
        <div>${this.localize('server-unreachable-description')}</div>
        <span
          >${this.localize(
            this.isServerManaged
              ? 'server-unreachable-manual-description'
              : 'server-unreachable-managed-description'
          )}</span
        >
        <div class="button-container">
          ${this.isServerManaged
            ? html`<md-text-button @click=${this.destroyServer}
                >${this.localize('server-destroy')}</md-text-button
              >`
            : html`<md-text-button @click=${this.removeServer}
                >${this.localize('server-remove')}</md-text-button
              >`}
          <md-text-button
            class="try-again-btn"
            @click=${() => this.retryDisplayingServer?.()}
            >${this.localize('retry')}</md-text-button
          >
        </div>
      </div>
    `;
  }

  private renderManagementView() {
    return html`
      <div class="server-header">
        <div class="server-name">
          <h3>${this.serverName}</h3>
          <div class="overflow-menu">
            <md-icon-button
              @click=${(event: Event) => {
                this.overflowMenu.anchorElement =
                  event.currentTarget as HTMLElement;
                this.overflowMenu.show();
              }}
              ><md-icon>more_vert</md-icon></md-icon-button
            >
            <md-menu
              id="overflowMenu"
              positioning="popover"
              anchor-corner="end-end"
              menu-corner="start-end"
            >
              ${this.isServerManaged
                ? html`<md-menu-item @click=${this.destroyServer}
                    ><md-icon slot="start">remove_circle_outline</md-icon>
                    <div slot="headline">
                      ${this.localize('server-destroy')}
                    </div></md-menu-item
                  >`
                : html`<md-menu-item @click=${this.removeServer}
                    ><md-icon slot="start">remove_circle_outline</md-icon>
                    <div slot="headline">
                      ${this.localize('server-remove')}
                    </div></md-menu-item
                  >`}
            </md-menu>
          </div>
        </div>
        <div class="server-location">
          ${getShortName(this.cloudLocation, this.localize)}
        </div>
      </div>
      <div class="tabs-container">
        <div class="tabs" role="tablist">
          ${this.renderTab('connections', this.accessKeyTabMessage)}
          ${this.renderTab(
            'metrics',
            this.localize('server-view-server-metrics-tab')
          )}
          ${this.renderTab('settings', this.localize('server-settings'))}
        </div>
      </div>
      ${this.showDonateBanner
        ? html`<donate-banner
            .link=${this.donateUrl}
            .localize=${this.localize}
          ></donate-banner>`
        : nothing}
      <div
        class="tab-panel"
        role="tabpanel"
        ?hidden=${this.selectedTab !== 'connections'}
      >
        <aside>${this.renderPrivacyStatement()}</aside>

        <div class="connections-container">
          ${this.hasServerMetricsData
            ? nothing
            : html`<md-linear-progress indeterminate></md-linear-progress>`}
          ${this.hasAccessKeyData
            ? html`
                <access-key-data-table
                  id="accessKeysContainer"
                  .accessKeys=${this.accessKeyData}
                  .language=${this.language}
                  .localize=${this.localize}
                  .serverVersion=${this.serverVersion}
                  .sortDirection=${this.accessKeyDataSortDirection}
                  .sortColumnId=${this.accessKeyDataSortColumnId}
                ></access-key-data-table>

                <div class="access-key-row">
                  <span class="access-key-container">
                    <md-icon-button
                      id="addAccessKeyButton"
                      class="access-key-icon"
                      @click=${this.handleAddAccessKeyPressed}
                      ><md-icon>add</md-icon></md-icon-button
                    >
                    <div
                      class="add-new-key"
                      @click=${this.handleAddAccessKeyPressed}
                    >
                      ${this.localize('server-access-key-new')}
                    </div>
                  </span>
                </div>
              `
            : html`<div class="connections-loading-container">
                <outline-progress-spinner></outline-progress-spinner>
              </div>`}
        </div>
      </div>

      <div
        class="tab-panel metrics-panel"
        role="tabpanel"
        ?hidden=${this.selectedTab !== 'metrics'}
      >
        <aside>
          ${this.renderPrivacyStatement()}

          <a
            class="advanced-metrics-link"
            href="https://developer.getoutline.org/vpn/management/metrics"
          >
            <span class="advanced-metrics-link-text"
              >${this.localize(
                'server-view-server-metrics-advanced-metrics-link'
              )}</span
            >
            <md-icon class="advanced-metrics-link-icon">open_in_new</md-icon>
          </a>
        </aside>

        ${this.hasServerMetricsData
          ? html`
              <server-metrics-bandwidth-row
                .dataLimitBytes=${this.monthlyOutboundTransferBytes}
                .hasAccessKeyDataLimits=${this.hasAccessKeyDataLimits}
                .language=${this.language}
                .localize=${this.localize}
                .locations=${this.serverMetricsBandwidthLocations}
                .metrics=${this.serverMetricsData}
              ></server-metrics-bandwidth-row>
              <server-metrics-tunnel-time-row
                .language=${this.language}
                .localize=${this.localize}
                .locations=${this.serverMetricsTunnelTimeLocations}
                .metrics=${this.serverMetricsData}
              ></server-metrics-tunnel-time-row>
            `
          : html`<div class="metrics-loading-container">
              <outline-progress-spinner></outline-progress-spinner>
            </div>`}
      </div>

      <div
        class="tab-panel"
        role="tabpanel"
        ?hidden=${this.selectedTab !== 'settings'}
      >
        <outline-server-settings
          id="serverSettings"
          .metricsId=${this.metricsId}
          .serverHostname=${this.serverHostname}
          .serverName=${this.serverName}
          .serverVersion=${this.serverVersion}
          .isHostnameEditable=${this.isHostnameEditable}
          .serverManagementApiUrl=${this.serverManagementApiUrl}
          .serverPortForNewAccessKeys=${this.serverPortForNewAccessKeys}
          .isAccessKeyPortEditable=${this.isAccessKeyPortEditable}
          .defaultDataLimit=${formatting.bytesToDisplayDataAmount(
            this.defaultDataLimitBytes
          )}
          .isDefaultDataLimitEnabled=${this.isDefaultDataLimitEnabled}
          .supportsDefaultDataLimit=${this.supportsDefaultDataLimit}
          .showFeatureMetricsDisclaimer=${this.showFeatureMetricsDisclaimer}
          .serverCreationDate=${this.serverCreationDate}
          .serverMonthlyCost=${this.monthlyCost}
          .serverMonthlyTransferLimit=${this.formatBytesTransferred(
            this.monthlyOutboundTransferBytes
          )}
          .cloudId=${this.cloudId}
          .cloudLocation=${this.cloudLocation}
          .metricsEnabled=${this.metricsEnabled}
          .language=${this.language}
          .localize=${this.localize}
          @DefaultDataLimitEnabledChanged=${(
            event: CustomEvent<{value: boolean}>
          ) => {
            this.isDefaultDataLimitEnabled = event.detail.value;
          }}
        >
        </outline-server-settings>
      </div>
    `;
  }

  private renderTab(tab: ServerViewTab, label: string) {
    return html`
      <button
        id="${tab}Tab"
        class="tab"
        role="tab"
        aria-selected=${this.selectedTab === tab}
        @click=${() => {
          this.selectedTab = tab;
        }}
      >
        ${label}
      </button>
    `;
  }

  private renderPrivacyStatement() {
    return html`
      <p class="privacy-statement">
        <span class="privacy-statement-text"
          >${this.localize('server-view-privacy-statement')}</span
        >
        <a
          class="privacy-statement-link"
          href="https://getoutline.org/policies/data-collection"
          >${this.localize('server-view-privacy-statement-link')}</a
        >
      </p>
    `;
  }

  protected updated(changedProperties: PropertyValues<this>) {
    if (
      changedProperties.has('selectedTab') &&
      this.selectedTab === 'settings'
    ) {
      this.closeAddAccessKeyHelpBubble();
      this.closeGetConnectedHelpBubble();
      this.closeDataLimitsHelpBubble();
      this.serverSettings.setServerName(this.serverName);
    }
  }

  // Help bubbles should be shown after this outline-server-view
  // is on the screen (e.g. it is the selected server). If help bubbles
  // are initialized before this point, they can't be positioned and
  // they will appear in the top left of the view.
  showGetConnectedHelpBubble() {
    return this.showHelpBubble('getConnectedHelpBubble', 'accessKeysContainer');
  }

  showAddAccessKeyHelpBubble() {
    return this.showHelpBubble(
      'addAccessKeyHelpBubble',
      'addAccessKeyButton',
      'down',
      'left'
    );
  }

  showDataLimitsHelpBubble() {
    return this.showHelpBubble(
      'dataLimitsHelpBubble',
      'settingsTab',
      'up',
      'right'
    );
  }

  /** Displays `name` in the settings, e.g. to undo a change that could not be saved. */
  resetServerNameSetting(name: string) {
    this.serverSettings.serverName = name;
  }

  private get accessKeyTabMessage() {
    return this.localize(
      'server-view-access-keys-tab',
      'accessKeyCount',
      this.hasAccessKeyData
        ? new Intl.NumberFormat(this.language).format(this.accessKeyData.length)
        : '...'
    );
  }

  private get hasAccessKeyDataLimits() {
    if (!this.accessKeyData) {
      return false;
    }

    return (
      !this.isDefaultDataLimitEnabled &&
      !this.accessKeyData.some(({dataLimit}) => dataLimit)
    );
  }

  private get isServerManaged() {
    return !!this.cloudId;
  }

  private getHelpBubble(helpBubbleId: string) {
    return this.shadowRoot.querySelector<OutlineHelpBubble>(`#${helpBubbleId}`);
  }

  private closeAddAccessKeyHelpBubble() {
    this.getHelpBubble('addAccessKeyHelpBubble').hide();
  }

  private closeGetConnectedHelpBubble() {
    this.getHelpBubble('getConnectedHelpBubble').hide();
  }

  private closeDataLimitsHelpBubble() {
    this.getHelpBubble('dataLimitsHelpBubble').hide();
  }

  private handleAddAccessKeyPressed() {
    this.dispatchEvent(makePublicEvent('AddAccessKeyRequested'));
    this.closeAddAccessKeyHelpBubble();
  }

  private formatBytesTransferred(numBytes: number, emptyValue = '') {
    if (!numBytes) {
      // numBytes may not be set for manual servers, or may be 0 for
      // unused access keys.
      return emptyValue;
    }
    return formatting.formatBytes(numBytes, this.language);
  }

  private showHelpBubble(
    helpBubbleId: string,
    positionTargetId: string,
    arrowDirection = 'down',
    arrowAlignment = 'right'
  ) {
    return new Promise(resolve => {
      const helpBubble = this.getHelpBubble(helpBubbleId);
      const target = this.shadowRoot.querySelector(`#${positionTargetId}`);
      helpBubble.show(target, arrowDirection, arrowAlignment);
      helpBubble.addEventListener('outline-help-bubble-dismissed', resolve, {
        once: true,
      });
    });
  }

  destroyServer() {
    this.dispatchEvent(
      makePublicEvent('DeleteServerRequested', {serverId: this.serverId})
    );
  }

  removeServer() {
    this.dispatchEvent(
      makePublicEvent('ForgetServerRequested', {serverId: this.serverId})
    );
  }
}

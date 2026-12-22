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
import '@material/web/menu/menu.js';

import type {MdMenu} from '@material/web/menu/menu.js';
import './outline-about-dialog';
import './outline-do-oauth-step';
import './outline-gcp-oauth-step';
import '../outline-gcp-create-server-app';
import './outline-feedback-dialog';
import './outline-survey-dialog';
import './outline-intro-step';
import './outline-metrics-option-dialog';
import './outline-per-key-data-limit-dialog';
import './outline-language-picker';
import './outline-manual-server-entry';
import './outline-modal-dialog';
import './outline-region-picker-step';
import './outline-server-list';
import './outline-share-dialog';
import './outline-tos-view';

import './if_messages';

import {css, html, LitElement, nothing, PropertyValues} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';

import {DisplayCloudId} from './cloud-assets';
import {COMMON_STYLES} from './cloud-install-styles';
import type {OutlineAboutDialog} from './outline-about-dialog';
import type {OutlineDoOauthStep} from './outline-do-oauth-step';
import type {OutlineFeedbackDialog} from './outline-feedback-dialog';
import type {GcpConnectAccountApp} from './outline-gcp-oauth-step';
import type {LanguageDef} from './outline-language-picker';
import type {OutlineManualServerEntry} from './outline-manual-server-entry';
import type {OutlineMetricsOptionDialog} from './outline-metrics-option-dialog';
import type {OutlineModalDialog} from './outline-modal-dialog';
import type {OutlinePerKeyDataLimitDialog} from './outline-per-key-data-limit-dialog';
import type {OutlineRegionPicker} from './outline-region-picker-step';
import type {
  OutlineServerList,
  ServerViewListEntry,
} from './outline-server-list';
import type {ServerView} from './outline-server-view';
import type {OutlineShareDialog} from './outline-share-dialog';
import {DONATE_URL} from '../donate';
import {Localizer, makeLocalizer, Messages} from '../localization';
import type {GcpCreateServerApp} from '../outline-gcp-create-server-app';

const TOS_ACK_LOCAL_STORAGE_KEY = 'tos-ack';

/**
 * Below this window width the drawer no longer fits next to the content, so it is replaced by
 * the side bar. This sets the minimum layout area to 648px.
 */
const NARROW_LAYOUT_QUERY = '(max-width: 1255px)';

/** A cloud account to be displayed */
type AccountListEntry = {
  id: string;
  name: string;
};

/** An access key to be displayed */
export type ServerListEntry = {
  id: string;
  accountId: string;
  name: string;
  isSynced: boolean;
};

function compareServersByName(a: ServerListEntry, b: ServerListEntry) {
  const aName = a.name.toUpperCase();
  const bName = b.name.toUpperCase();
  if (aName < bName) {
    return -1;
  } else if (aName > bName) {
    return 1;
  }
  return 0;
}

@customElement('app-root')
export class AppRoot extends LitElement {
  @property({type: String}) language = 'en';
  @property({type: Array}) supportedLanguages: LanguageDef[] = [];
  @property({type: Array}) serverList: ServerListEntry[] = [];
  @property({type: String}) selectedServerId = '';
  @property({type: Object}) digitalOceanAccount: AccountListEntry = null;
  @property({type: Object}) gcpAccount: AccountListEntry = null;
  @property({type: String, attribute: 'outline-version'}) outlineVersion = '';
  @property({type: String}) donateUrl = DONATE_URL;
  @property({type: Boolean}) showDonateBanner = false;
  @property({type: String}) currentPage = 'intro';
  @property({type: Object}) featureFlags: {[key: string]: boolean} = {
    serverMetricsTab: false,
  };
  /**
   * Returns the message for an ID in the current language. It is replaced whenever the language
   * changes, so that the components it is passed to render again.
   */
  @property({attribute: false}) localize: Localizer = makeLocalizer('en');

  @state() private hasAcceptedTos =
    !!window.localStorage[TOS_ACK_LOCAL_STORAGE_KEY];
  /** Whether the window is too narrow to fit the drawer next to the content. */
  @state() private windowIsNarrow = false;
  /** Whether the user collapsed the drawer in a window that is wide enough to fit it. */
  @state() private forceNarrow = false;
  /** Whether the drawer is shown over the content. Only applies to the narrow layout. */
  @state() private drawerOpened = false;
  @state() private toastMessage = '';
  @state() private toastOpened = false;

  private readonly narrowLayoutQuery = window.matchMedia(NARROW_LAYOUT_QUERY);
  private toastTimeout: number = null;
  private toastShowTimeout: number = null;

  static styles = [
    COMMON_STYLES,
    css`
      :host {
        --drawer-width: 256px;
        --side-bar-width: 48px;
        display: block;
      }
      .app-container {
        margin: 0 auto;
      }
      /* Large display desktops */
      @media (min-width: 1281px) {
        .app-container {
          max-width: 1200px;
        }
      }
      @media (max-width: 1280px) {
        .app-container {
          margin-inline-start: 50px;
        }
      }
      .content {
        transition: margin 0.2s;
      }
      .wide .content {
        margin-inline-start: var(--drawer-width);
      }
      md-icon-button {
        --md-icon-button-state-layer-height: 40px;
        --md-icon-button-state-layer-width: 40px;
      }

      /* Toast */
      #toast {
        align-items: center;
        background: #323232;
        border: none;
        border-radius: 2px;
        box-shadow: 0 2px 5px 0 rgba(0, 0, 0, 0.26);
        box-sizing: border-box;
        color: #f1f1f1;
        display: flex;
        font-size: 14px;
        gap: 24px;
        /* Reset the position that browsers give to popovers. */
        inset: auto;
        inset-block-end: 12px;
        inset-inline-start: 12px;
        justify-content: space-between;
        margin: 0;
        max-width: 450px;
        min-width: 288px;
        opacity: 0;
        padding: 24px;
        position: fixed;
        transform: translateY(100px);
        transition:
          transform 0.3s,
          opacity 0.3s,
          visibility 0.3s;
        visibility: hidden;
        z-index: 10;
      }
      #toast.opened {
        opacity: 1;
        transform: none;
        visibility: visible;
      }
      #toast md-icon-button {
        /* prevents the icon from resizing when there is a long message in the toast */
        flex-shrink: 0;
        --md-icon-button-state-layer-height: 20px;
        --md-icon-button-state-layer-width: 20px;
        --md-icon-button-icon-size: 20px;
      }

      /* Drawer */
      #appDrawer {
        background-color: var(--background-contrast-color);
        bottom: 0;
        box-sizing: border-box;
        color: var(--medium-gray);
        display: flex;
        flex-direction: column;
        inset-inline-start: 0;
        justify-content: space-between;
        position: fixed;
        top: 0;
        transition:
          transform 0.2s,
          visibility 0.2s;
        width: var(--drawer-width);
        z-index: 3;
      }
      .narrow #appDrawer {
        box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);
        transform: translateX(-100%);
        visibility: hidden;
      }
      :host(:dir(rtl)) .narrow #appDrawer {
        transform: translateX(100%);
      }
      .narrow.drawer-opened #appDrawer {
        transform: none;
        visibility: visible;
      }
      #scrim {
        background: rgba(0, 0, 0, 0.5);
        inset: 0;
        opacity: 0;
        position: fixed;
        transition:
          opacity 0.2s,
          visibility 0.2s;
        visibility: hidden;
        z-index: 2;
      }
      .narrow.drawer-opened #scrim {
        opacity: 1;
        visibility: visible;
      }
      #appDrawer > * {
        box-sizing: border-box;
        width: 100%;
      }
      .toolbar {
        align-items: center;
        color: var(--light-gray);
        display: flex;
        flex-shrink: 0;
        gap: 8px;
        height: 64px;
        padding: 0 16px;
      }
      .toolbar img {
        height: 16px;
        margin-top: 8px;
      }
      .servers {
        overflow-y: scroll;
        flex: 1;
      }
      .servers::-webkit-scrollbar {
        /* Do not display the scroll bar in the drawer or side bar. It is not styled on some platforms. */
        display: none;
      }
      .servers-section {
        padding: 12px 0;
        border-bottom: 1px solid var(--border-color);
      }
      .servers-section:last-child {
        border-bottom: none;
      }
      .servers-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding-inline-start: 24px;
        line-height: 39px;
      }
      .servers-header > span {
        flex: 1;
      }
      .overflow-menu-anchor {
        position: relative;
      }
      .do-overflow-menu {
        padding: 24px;
        color: var(--dark-gray);
        text-align: start;
        display: flex;
        flex-direction: column;
        line-height: normal;
      }
      .do-overflow-menu h4 {
        margin-top: 0;
        white-space: nowrap;
      }
      .do-overflow-menu .account-info {
        display: flex;
        align-items: center;
      }
      .do-overflow-menu .account-info img {
        margin-inline-end: 12px;
        width: 24px;
      }
      .do-overflow-menu .sign-out-button {
        margin-top: 24px;
        align-self: flex-end;
        font-weight: bold;
        cursor: pointer;
        text-transform: uppercase;
      }
      .servers-container {
        padding-inline-end: 12px; /* In case the server name is wraps. */
      }
      .server {
        display: flex;
        align-items: center;
        width: 100%; /* For the side bar icons. */
        margin: 18px 0;
        padding: 6px 0;
        cursor: pointer;
      }
      .server.selected {
        color: white;
        border-inline-start: 2px solid var(--primary-green);
      }
      @keyframes rotate {
        0% {
          transform: rotate(0deg);
        }
        100% {
          transform: rotate(360deg);
        }
      }
      .server.syncing {
        cursor: wait;
      }
      .syncing .server-icon {
        animation: rotate 1.75s ease-out infinite;
        opacity: 0.5;
      }
      .server-icon {
        width: 22px;
        height: 22px;
        /* Prevent the image from shrinking when the server title spans multiple lines */
        min-width: 22px !important;
        margin: 0 24px;
      }
      .selected > .server-icon {
        /* Account for the selected border width to preserve center alignment. */
        margin-inline-start: 22px;
      }
      .add-server-section {
        padding: 24px 0;
        text-transform: uppercase;
        color: var(--primary-green);
        font-size: 12px;
        letter-spacing: 0.6px;
        border-top: 1px solid var(--border-color);
        border-bottom: 1px solid var(--border-color);
        cursor: pointer;
      }
      .icon-item {
        align-items: center;
        display: flex;
        min-height: 48px;
      }
      #appDrawer .add-server-section .icon-item {
        margin-inline-start: 24px;
        gap: 24px;
      }
      .links {
        padding: 8px 0;
      }
      .links > * {
        display: block;
        cursor: pointer;
        padding-inline-start: 24px;
        font-size: 14px;
        line-height: 40px;
        outline: none;
      }
      #appDrawer a {
        color: inherit;
      }
      #appDrawer a:focus {
        outline: none;
      }
      #links-footer {
        margin-top: 36px;
      }
      #appDrawer .manager-resources-link {
        color: var(--primary-green);
        display: flex;
        align-items: center;
        gap: 0.25rem;
      }
      .legal-links {
        margin: 0 -6px;
      }
      .legal-links > * {
        margin: 0 6px;
      }
      #language-row {
        display: flex;
        align-items: center;
        gap: 22px;
      }
      .link-icon {
        --md-icon-size: 16px;
        vertical-align: middle;
      }
      outline-language-picker {
        width: 156px;
      }

      /* Side bar */
      #sideBar {
        background-color: var(--background-contrast-color);
        bottom: 0;
        inset-inline-start: 0;
        position: fixed;
        top: 0;
        width: var(--side-bar-width);
        z-index: 1;
      }
      .side-bar-container {
        height: 100%;
        text-align: center;
        color: var(--light-gray);
        display: flex;
        flex-direction: column;
      }
      .side-bar-container .servers {
        flex: initial; /* Prevent the server list pushing down the add server button. */
      }
      .side-bar-section {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 12px 0;
        border-bottom: 1px solid var(--border-color);
      }
      a.side-bar-section {
        color: var(--light-gray);
      }
      .side-bar-section.menu {
        min-height: 32px;
      }
      .side-bar-section.servers-section {
        padding: 24px 0;
      }
      .side-bar-section.add-server-section {
        color: var(--primary-green);
      }
      .side-bar-section .server {
        justify-content: center;
        margin: 12px auto;
        padding: 2px 0;
      }
      .side-bar-section .provider-icon {
        margin-bottom: 12px;
        padding: 12px 0;
        opacity: 0.54;
        filter: grayscale(100%);
      }
      .side-bar-section:last-child {
        flex: 1 0 24px;
        border-bottom: none;
      }
      .side-bar-section .server-icon {
        margin: 0;
      }

      /* Licenses */
      #licenses {
        max-width: 80vw;
      }
      #licenses .scrollable {
        max-height: 60vh;
        overflow-y: auto;
      }
      #licensesText {
        white-space: pre-wrap;
      }
    `,
  ];

  constructor() {
    super();

    this.addEventListener('RegionSelected', this.handleRegionSelected);
    this.addEventListener(
      'SetUpGenericCloudProviderRequested',
      this.handleSetUpGenericCloudProviderRequested
    );
    this.addEventListener('SetUpAwsRequested', this.handleSetUpAwsRequested);
    this.addEventListener('SetUpGcpRequested', this.handleSetUpGcpRequested);
    this.addEventListener(
      'ManualServerEntryCancelled',
      this.handleManualCancelled
    );
  }

  override connectedCallback() {
    super.connectedCallback();
    this.windowIsNarrow = this.narrowLayoutQuery.matches;
    this.narrowLayoutQuery.addEventListener('change', this.onWindowWidthChange);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.narrowLayoutQuery.removeEventListener(
      'change',
      this.onWindowWidthChange
    );
  }

  private readonly onWindowWidthChange = (event: MediaQueryListEvent) => {
    this.windowIsNarrow = event.matches;
    this.drawerOpened = false;
  };

  /** Whether the drawer is collapsed, either by the window width or by the user. */
  private get isNarrow() {
    return this.windowIsNarrow || this.forceNarrow;
  }

  private get shouldShowSideBar() {
    return this.isNarrow && !this.drawerOpened;
  }

  override render() {
    return html`
      <outline-tos-view
        id="tosView"
        ?hidden=${this.hasAcceptedTos}
        .localize=${this.localize}
        @TermsOfServiceAccepted=${this.onTermsOfServiceAccepted}
      ></outline-tos-view>

      <div
        ?hidden=${!this.hasAcceptedTos}
        class="${this.isNarrow ? 'narrow' : 'wide'} ${this.drawerOpened
          ? 'drawer-opened'
          : ''}"
      >
        <div id="scrim" @click=${this.maybeCloseDrawer}></div>
        <div id="appDrawer">
          <div class="toolbar">
            <md-icon-button @click=${this.toggleAppDrawer}
              ><md-icon>menu</md-icon></md-icon-button
            >
            <div><img src="images/outline-manager-logo.svg" /></div>
          </div>

          <!-- Servers section -->
          <div class="servers">${this.renderExpandedServers()}</div>

          <!-- Add server -->
          <div class="add-server-section" @click=${this.showIntro}>
            <div class="icon-item">
              <md-icon>add</md-icon>${this.localize('servers-add')}
            </div>
          </div>

          <!-- Links section -->
          <div class="links">
            <span @click=${this.maybeCloseDrawer}>
              <a class="manager-resources-link" href=${this.donateUrl}>
                <md-icon class="link-icon">favorite</md-icon>
                <span>${this.localize('nav-donate')}</span>
                <md-icon class="link-icon">open_in_new</md-icon>
              </a>
            </span>
            <if-messages
              message-ids="manager-resources"
              .localize=${this.localize}
            >
              <a
                class="manager-resources-link"
                href="https://support.getoutline.org/manager/server-setup/setup-server"
              >
                <span>${this.localize('manager-resources')}</span>
                <md-icon class="link-icon">open_in_new</md-icon>
              </a>
            </if-messages>
            <span @click=${this.maybeCloseDrawer}>
              <a href="https://getoutline.org/policies/data-collection">
                <span>${this.localize('nav-data-collection')}</span>
                <md-icon class="link-icon">open_in_new</md-icon>
              </a>
            </span>
            <span @click=${this.submitFeedbackTapped}
              >${this.localize('nav-feedback')}</span
            >
            <span @click=${this.maybeCloseDrawer}>
              <a href="https://support.getoutline.org">
                <span>${this.localize('nav-help')}</span>
                <md-icon class="link-icon">open_in_new</md-icon>
              </a>
            </span>
            <span @click=${this.aboutTapped}
              >${this.localize('nav-about')}</span
            >
            <div id="links-footer">
              <div id="language-row">
                <md-icon>language</md-icon>
                <outline-language-picker
                  .selectedLanguage=${this.language}
                  .languages=${this.supportedLanguages}
                ></outline-language-picker>
              </div>
              <div class="legal-links" @click=${this.maybeCloseDrawer}>
                <a href="https://getoutline.org/policies/privacy">
                  <span>${this.localize('nav-privacy')}</span>
                  <md-icon class="link-icon">open_in_new</md-icon>
                </a>
                <a href="https://getoutline.org/policies/terms-of-service">
                  <span>${this.localize('nav-terms')}</span>
                  <md-icon class="link-icon">open_in_new</md-icon>
                </a>
                <span @click=${this.showLicensesTapped}
                  >${this.localize('nav-licenses')}</span
                >
              </div>
            </div>
          </div>
        </div>

        <!-- Side bar -->
        <div id="sideBar" ?hidden=${!this.shouldShowSideBar}>
          <div class="side-bar-container">
            <div class="side-bar-section menu">
              <md-icon-button @click=${this.toggleAppDrawer}
                ><md-icon>menu</md-icon></md-icon-button
              >
            </div>
            <div class="servers">${this.renderMinimizedServers()}</div>
            <div
              class="side-bar-section add-server-section"
              @click=${this.showIntro}
            >
              <div class="icon-item"><md-icon>add</md-icon></div>
            </div>
            <a
              class="side-bar-section"
              href=${this.donateUrl}
              title=${this.localize('nav-donate')}
            >
              <div class="icon-item"><md-icon>favorite</md-icon></div>
            </a>
          </div>
        </div>

        <div class="content">
          <div class="app-container">
            <outline-intro-step
              id="intro"
              ?hidden=${this.currentPage !== 'intro'}
              .digitalOceanAccountName=${this.digitalOceanAccount?.name ?? null}
              .gcpAccountName=${this.gcpAccount?.name ?? null}
              .localize=${this.localize}
            ></outline-intro-step>
            <outline-do-oauth-step
              id="digitalOceanOauth"
              ?hidden=${this.currentPage !== 'digitalOceanOauth'}
              .localize=${this.localize}
            ></outline-do-oauth-step>
            <outline-gcp-oauth-step
              id="gcpOauth"
              ?hidden=${this.currentPage !== 'gcpOauth'}
              .localize=${this.localize}
            ></outline-gcp-oauth-step>
            <outline-gcp-create-server-app
              id="gcpCreateServer"
              ?hidden=${this.currentPage !== 'gcpCreateServer'}
              .localize=${this.localize}
              .language=${this.language}
            ></outline-gcp-create-server-app>
            <outline-manual-server-entry
              id="manualEntry"
              ?hidden=${this.currentPage !== 'manualEntry'}
              .localize=${this.localize}
            ></outline-manual-server-entry>
            <!-- TODO: Move to a new outline-do-oauth-step. -->
            <outline-region-picker-step
              id="regionPicker"
              ?hidden=${this.currentPage !== 'regionPicker'}
              .localize=${this.localize}
              .language=${this.language}
            ></outline-region-picker-step>
            <outline-server-list
              id="serverView"
              ?hidden=${this.currentPage !== 'serverView'}
              .serverList=${this.serverViewList}
              .selectedServerId=${this.selectedServerId}
              .language=${this.language}
              .localize=${this.localize}
              .featureFlags=${this.featureFlags}
              .donateUrl=${this.donateUrl}
              .showDonateBanner=${this.showDonateBanner}
            ></outline-server-list>
          </div>
        </div>

        <div
          id="toast"
          class=${this.toastOpened ? 'opened' : ''}
          role="alert"
          popover="manual"
        >
          <span>${this.toastMessage}</span>
          <md-icon-button @click=${this.closeError}
            ><md-icon>close</md-icon></md-icon-button
          >
        </div>

        <outline-survey-dialog
          id="surveyDialog"
          .localize=${this.localize}
        ></outline-survey-dialog>
        <outline-feedback-dialog
          id="feedbackDialog"
          .localize=${this.localize}
        ></outline-feedback-dialog>
        <outline-about-dialog
          id="aboutDialog"
          .outlineVersion=${this.outlineVersion}
          .donateUrl=${this.donateUrl}
          .localize=${this.localize}
        ></outline-about-dialog>
        <outline-modal-dialog id="modalDialog"></outline-modal-dialog>
        <outline-share-dialog
          id="shareDialog"
          .localize=${this.localize}
        ></outline-share-dialog>
        <outline-metrics-option-dialog
          id="metricsDialog"
          .localize=${this.localize}
        ></outline-metrics-option-dialog>
        <outline-per-key-data-limit-dialog
          id="perKeyDataLimitDialog"
          .language=${this.language}
          .localize=${this.localize}
        ></outline-per-key-data-limit-dialog>

        <dialog id="licenses" @cancel=${(e: Event) => e.preventDefault()}>
          <div class="scrollable">
            <code id="licensesText">${this.localize('error-licenses')}</code>
          </div>
          <div class="buttons">
            <md-text-button @click=${this.closeLicenses}
              >${this.localize('close')}</md-text-button
            >
          </div>
        </dialog>
      </div>
    `;
  }

  private renderExpandedServers() {
    return html`
      <!-- DigitalOcean servers -->
      <div class="servers-section" ?hidden=${!this.digitalOceanAccount}>
        <div class="servers-header">
          <span>${this.localize('servers-digitalocean')}</span>
          ${this.renderAccountMenu(
            'digitalOceanMenu',
            this.localize('digitalocean-disconnect-account'),
            'images/digital_ocean_logo.svg',
            this.digitalOceanAccount,
            this.digitalOceanSignOutTapped
          )}
        </div>
        <div class="servers-container">
          ${this.accountServers(this.digitalOceanAccount).map(server =>
            this.renderServer(server, true)
          )}
        </div>
      </div>
      <!-- GCP servers -->
      <div class="servers-section" ?hidden=${!this.gcpAccount}>
        <div class="servers-header">
          <span>${this.localize('servers-gcp')}</span>
          ${this.renderAccountMenu(
            'gcpMenu',
            this.localize('gcp-disconnect-account'),
            'images/gcp-logo.svg',
            this.gcpAccount,
            this.gcpSignOutTapped
          )}
        </div>
        <div class="servers-container">
          ${this.accountServers(this.gcpAccount).map(server =>
            this.renderServer(server, true)
          )}
        </div>
      </div>
      <!-- Manual servers -->
      <div class="servers-section" ?hidden=${this.manualServers.length === 0}>
        <div class="servers-header">
          <span>${this.localize('servers-manual')}</span>
        </div>
        <div class="servers-container">
          ${this.manualServers.map(server => this.renderServer(server, true))}
        </div>
      </div>
    `;
  }

  private renderAccountMenu(
    menuId: string,
    title: string,
    logoPath: string,
    account: AccountListEntry,
    onSignOut: () => void
  ) {
    return html`
      <div class="overflow-menu-anchor">
        <md-icon-button @click=${() => this.openMenu(menuId)}
          ><md-icon>more_vert</md-icon></md-icon-button
        >
        <md-menu id=${menuId} positioning="popover">
          <div class="do-overflow-menu">
            <h4>${title}</h4>
            <div class="account-info">
              <img src=${logoPath} />${account?.name ?? nothing}
            </div>
            <div
              class="sign-out-button"
              @click=${() => {
                this.closeMenu(menuId);
                onSignOut.call(this);
              }}
            >
              ${this.localize('disconnect')}
            </div>
          </div>
        </md-menu>
      </div>
    `;
  }

  private renderMinimizedServers() {
    return html`
      <!-- DigitalOcean servers -->
      <div
        class="side-bar-section servers-section"
        ?hidden=${!this.digitalOceanAccount}
      >
        <img class="provider-icon" src="images/do_white_logo.svg" />
        ${this.accountServers(this.digitalOceanAccount).map(server =>
          this.renderServer(server, false)
        )}
      </div>
      <!-- GCP servers -->
      <div class="side-bar-section servers-section" ?hidden=${!this.gcpAccount}>
        <img class="provider-icon" src="images/gcp-logo.svg" />
        ${this.accountServers(this.gcpAccount).map(server =>
          this.renderServer(server, false)
        )}
      </div>
      <!-- Manual servers -->
      <div
        class="side-bar-section servers-section"
        ?hidden=${this.manualServers.length === 0}
      >
        <img class="provider-icon" src="images/cloud.svg" />
        ${this.manualServers.map(server => this.renderServer(server, false))}
      </div>
    `;
  }

  private renderServer(server: ServerListEntry, showName: boolean) {
    const isSelected =
      !!this.selectedServerId && this.selectedServerId === server.id;
    const classes = ['server'];
    if (isSelected) {
      classes.push('selected');
    }
    if (!server.isSynced) {
      classes.push('syncing');
    }
    return html`
      <div class=${classes.join(' ')} @click=${() => this.showServer(server)}>
        <img
          class="server-icon"
          src="images/${isSelected
            ? 'server-icon-selected.png'
            : 'server-icon.png'}"
        />
        ${showName ? html`<span>${server.name}</span>` : nothing}
      </div>
    `;
  }

  protected override updated(changedProperties: PropertyValues) {
    if (
      changedProperties.has('currentPage') &&
      this.currentPage !== 'gcpCreateServer'
    ) {
      // The refresh loop will be restarted by App, which calls
      // GcpCreateServerApp.start() whenever it switches back to this page.
      this.element<GcpCreateServerApp>(
        'gcpCreateServer'
      ).stopRefreshingBillingAccounts();
    }
  }

  /**
   * Returns the element with the given ID in this component's shadow root, rendering the
   * component first if it has not rendered yet.
   */
  private element<T extends Element>(id: string): T {
    if (!this.hasUpdated) {
      this.performUpdate();
    }
    return this.renderRoot.querySelector<T>(`#${id}`);
  }

  /**
   * Fetches a translation file and returns a Promise which resolves with its messages or rejects
   * when there was an error loading it.
   *
   *  @param language The language code of the translation file to fetch, eg 'en'
   */
  private fetchMessages(language: string): Promise<Messages> {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('GET', `./messages/${language}.json`);
      request.responseType = 'json';
      request.onload = () => {
        if (request.response && typeof request.response === 'object') {
          resolve(request.response);
        } else {
          reject(
            new Error(`Failed to load resources for language ${language}`)
          );
        }
      };
      request.onerror = () =>
        reject(new Error(`Failed to load resources for language ${language}`));
      request.send();
    });
  }

  /**
   * Loads the translations for a language and returns a Promise which resolves with them or
   * rejects when there was an error loading translations.
   *
   * The requested language is merged on top of English, so that strings which have not been
   * translated yet are displayed in English instead of as raw message keys.
   *
   *  @param language The language code to load translations for, eg 'en'
   */
  private async loadLanguageResources(language: string): Promise<Messages> {
    const [english, translated] = await Promise.all([
      this.fetchMessages('en'),
      language === 'en' ? Promise.resolve({}) : this.fetchMessages(language),
    ]);
    return {...english, ...translated};
  }

  /**
   * Sets the language for the application. The layout follows the text direction of the
   * document, which the caller sets through its `dir` attribute.
   * @param language The ISO language code for the new language, e.g. 'en'.
   */
  async setLanguage(language: string) {
    const messages = await this.loadLanguageResources(language);
    this.language = language;
    this.localize = makeLocalizer(language, messages);
  }

  hasTranslation(key: string) {
    const message = this.localize(key);
    return message !== key && message !== '';
  }

  showIntro() {
    this.maybeCloseDrawer();
    this.selectedServerId = '';
    this.currentPage = 'intro';
  }

  getDigitalOceanOauthFlow(onCancel: () => void): OutlineDoOauthStep {
    const oauthFlow = this.element<OutlineDoOauthStep>('digitalOceanOauth');
    oauthFlow.onCancel = onCancel;
    return oauthFlow;
  }

  showDigitalOceanOauthFlow() {
    this.currentPage = 'digitalOceanOauth';
  }

  getAndShowDigitalOceanOauthFlow(onCancel: () => void) {
    this.currentPage = 'digitalOceanOauth';
    const oauthFlow = this.getDigitalOceanOauthFlow(onCancel);
    oauthFlow.showConnectAccount();
    return oauthFlow;
  }

  getAndShowGcpOauthFlow(onCancel: () => void) {
    this.currentPage = 'gcpOauth';
    const oauthFlow = this.element<GcpConnectAccountApp>('gcpOauth');
    oauthFlow.onCancel = onCancel;
    return oauthFlow;
  }

  getAndShowGcpCreateServerApp(): GcpCreateServerApp {
    this.currentPage = 'gcpCreateServer';
    return this.element<GcpCreateServerApp>('gcpCreateServer');
  }

  getAndShowRegionPicker(): OutlineRegionPicker {
    this.currentPage = 'regionPicker';
    const regionPicker = this.element<OutlineRegionPicker>('regionPicker');
    regionPicker.reset();
    return regionPicker;
  }

  getManualServerEntry() {
    return this.element<OutlineManualServerEntry>('manualEntry');
  }

  showServerView() {
    this.currentPage = 'serverView';
  }

  /** Gets the ServerView for the server given by its id */
  async getServerView(displayServerId: string): Promise<ServerView> {
    // Wait for the server list to be passed down to the list of server views.
    await this.updateComplete;
    return this.element<OutlineServerList>('serverView').getServerView(
      displayServerId
    );
  }

  private handleRegionSelected(e: CustomEvent) {
    this.fire('SetUpDigitalOceanServerRequested', {
      region: e.detail.selectedLocation,
      metricsEnabled: e.detail.metricsEnabled,
    });
  }

  private handleSetUpGenericCloudProviderRequested() {
    this.handleManualServerSelected('generic');
  }

  private handleSetUpAwsRequested() {
    this.handleManualServerSelected('aws');
  }

  private handleSetUpGcpRequested() {
    this.handleManualServerSelected('gcp');
  }

  private handleManualServerSelected(cloudProvider: 'generic' | 'aws' | 'gcp') {
    const manualEntry = this.getManualServerEntry();
    manualEntry.clear();
    manualEntry.cloudProvider = cloudProvider;
    this.currentPage = 'manualEntry';
  }

  private handleManualCancelled() {
    this.currentPage = 'intro';
  }

  showError(errorMsg: string) {
    this.showToast(errorMsg, Infinity);
  }

  showNotification(message: string, durationMs = 3000) {
    this.showToast(message, durationMs);
  }

  /**
   * Show a toast with a message
   * @param duration in milliseconds
   */
  showToast(message: string, duration: number) {
    this.closeError();
    // Defer in order to trigger the toast animation, otherwise the
    // update happens in place.
    this.toastShowTimeout = window.setTimeout(() => {
      this.toastMessage = message;
      this.toastOpened = true;
      // Show the toast as a popover, so that it is displayed above any dialog that is open.
      const toast = this.element<HTMLElement>('toast');
      if (toast.showPopover) {
        if (toast.matches(':popover-open')) {
          toast.hidePopover();
        }
        toast.showPopover();
      }
      if (Number.isFinite(duration)) {
        this.toastTimeout = window.setTimeout(
          () => this.closeError(),
          duration
        );
      }
    }, 0);
  }

  closeError() {
    // A toast that is about to be shown is cancelled too. Otherwise its timer would later hide
    // the toast that replaced it.
    window.clearTimeout(this.toastShowTimeout);
    window.clearTimeout(this.toastTimeout);
    this.toastTimeout = null;
    this.toastOpened = false;
  }

  /**
   * @param cb a function which accepts a single boolean which is true
   *     iff
   *      the user chose to retry the failing operation.
   */
  showConnectivityDialog(cb: (retry: boolean) => void) {
    const dialogTitle = this.localize('error-connectivity-title');
    const dialogText = this.localize('error-connectivity');
    void this.showModalDialog(dialogTitle, dialogText, [
      this.localize('digitalocean-disconnect'),
      this.localize('retry'),
    ]).then(clickedButtonIndex => {
      cb(clickedButtonIndex === 1); // pass true if user clicked retry
    });
  }

  getConfirmation(
    title: string,
    text: string,
    confirmButtonText: string,
    continueFunc: () => void
  ) {
    void this.showModalDialog(title, text, [
      this.localize('cancel'),
      confirmButtonText,
    ]).then(clickedButtonIndex => {
      if (clickedButtonIndex === 1) {
        // user clicked to confirm.
        continueFunc();
      }
    });
  }

  private onTermsOfServiceAccepted() {
    window.localStorage[TOS_ACK_LOCAL_STORAGE_KEY] = Date.now();
    this.hasAcceptedTos = true;
  }

  private toggleAppDrawer() {
    if (this.isNarrow) {
      // Do not force narrow mode: if the window is wide enough, this expands the drawer.
      this.forceNarrow = false;
      // Otherwise the window width is below the responsive threshold, and the drawer is shown
      // over the content.
      this.drawerOpened = this.windowIsNarrow && !this.drawerOpened;
    } else {
      // Forcing narrow mode when the window width is above the responsive threshold collapses
      // the drawer.
      this.forceNarrow = true;
      this.drawerOpened = false;
    }
  }

  maybeCloseDrawer() {
    this.drawerOpened = false;
  }

  private submitFeedbackTapped() {
    void this.element<OutlineFeedbackDialog>('feedbackDialog').open();
    this.maybeCloseDrawer();
  }

  private aboutTapped() {
    this.element<OutlineAboutDialog>('aboutDialog').open();
    this.maybeCloseDrawer();
  }

  private openMenu(menuId: string) {
    const menu = this.element<MdMenu>(menuId);
    menu.anchorElement = menu.parentElement;
    menu.show();
  }

  private closeMenu(menuId: string) {
    this.element<MdMenu>(menuId).close();
  }

  private digitalOceanSignOutTapped() {
    this.fire('DigitalOceanSignOutRequested');
  }

  private gcpSignOutTapped() {
    this.fire('GcpSignOutRequested');
  }

  openManualInstallFeedback(prepopulatedMessage: string) {
    void this.element<OutlineFeedbackDialog>('feedbackDialog').open(
      prepopulatedMessage,
      true
    );
  }

  openShareDialog(accessKey: string) {
    this.element<OutlineShareDialog>('shareDialog').open(accessKey);
  }

  openPerKeyDataLimitDialog(
    keyName: string,
    activeDataLimitBytes: number,
    onDataLimitSet: (dataLimitBytes: number) => Promise<boolean>,
    onDataLimitRemoved: () => Promise<boolean>
  ) {
    void this.element<OutlinePerKeyDataLimitDialog>(
      'perKeyDataLimitDialog'
    ).open(keyName, activeDataLimitBytes, onDataLimitSet, onDataLimitRemoved);
  }

  showMetricsDialogForNewServer() {
    this.element<OutlineMetricsOptionDialog>(
      'metricsDialog'
    ).showMetricsOptInDialog();
  }

  /** @return A Promise which fulfills with the index of the button clicked. */
  showModalDialog(
    title: string,
    text: string,
    buttons: string[]
  ): Promise<number> {
    return this.element<OutlineModalDialog>('modalDialog').open(
      title,
      text,
      buttons
    );
  }

  closeModalDialog() {
    return this.element<OutlineModalDialog>('modalDialog').close();
  }

  private showLicensesTapped() {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      this.element<HTMLElement>('licensesText').innerText = xhr.responseText;
      this.element<HTMLDialogElement>('licenses').showModal();
    };
    xhr.onerror = () => {
      console.error('could not load license.txt');
    };
    xhr.open('GET', '/ui_components/licenses/licenses.txt', true);
    xhr.send();
  }

  private closeLicenses() {
    this.element<HTMLDialogElement>('licenses').close();
  }

  private accountServers(account: AccountListEntry): ServerListEntry[] {
    if (!account) {
      return [];
    }
    return this.serverList
      .filter(server => server.accountId === account.id)
      .sort(compareServersByName);
  }

  private get manualServers(): ServerListEntry[] {
    return this.serverList
      .filter(server => !server.accountId)
      .sort(compareServersByName);
  }

  private getCloudId(accountId: string): DisplayCloudId {
    // TODO: Replace separate account fields with a map.
    if (this.gcpAccount && accountId === this.gcpAccount.id) {
      return DisplayCloudId.GCP;
    } else if (
      this.digitalOceanAccount &&
      accountId === this.digitalOceanAccount.id
    ) {
      return DisplayCloudId.DO;
    }
    return null;
  }

  private get serverViewList(): ServerViewListEntry[] {
    return this.serverList.map(entry => ({
      id: entry.id,
      name: entry.name,
      cloudId: this.getCloudId(entry.accountId),
    }));
  }

  private showServer(server: ServerListEntry) {
    this.fire('ShowServerRequested', {displayServerId: server.id});
    this.maybeCloseDrawer();
  }

  private fire(name: string, detail?: unknown) {
    this.dispatchEvent(
      new CustomEvent(name, {bubbles: true, composed: true, detail})
    );
  }
}

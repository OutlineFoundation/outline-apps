/*
  Copyright 2020 The Outline Authors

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

import 'element-internals-polyfill';
import '@material/web/all.js';

import '../views/about_view';
import '../views/appearance_view';
import '../views/contact_view';
import '../views/language_view';
import '../views/licenses_view';
import '../views/root_view/add_access_key_dialog';
import '../views/root_view/auto_connect_dialog';
import '../views/root_view/error_details_dialog';
import '../views/root_view/privacy_acknowledgement_dialog';
import '../views/root_view/root_header';
import '../views/root_view/root_navigation';
import '../views/servers_view';

import * as i18n from '@outline/infrastructure/i18n';
import {css, html, LitElement, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';

import {DONATE_URL} from '../app/donate';
import {makeLocalizer, type Messages} from '../app/localization';
import type {OutlineErrorReporter} from '../shared/error_reporter';
import type {ContactView} from '../views/contact_view';
import type {LanguageDef} from '../views/language_view';
import type {AddAccessKeyDialog} from '../views/root_view/add_access_key_dialog';
import type {AutoConnectDialog} from '../views/root_view/auto_connect_dialog';
import type {ErrorDetailsDialog} from '../views/root_view/error_details_dialog';
import type {PrivacyAcknowledgementDialog} from '../views/root_view/privacy_acknowledgement_dialog';
import type {RootNavigation} from '../views/root_view/root_navigation';
import type {ServerList, ServerListItem} from '../views/servers_view';

const DATA_COLLECTION_URL = 'https://getoutline.org/policies/data-collection';

const DEFAULT_LANGUAGE = 'en';

/** How long a toast stays open when the caller does not say, in milliseconds. */
const DEFAULT_TOAST_DURATION_MS = 3000;

/**
 * How long to wait before opening a toast, in milliseconds. It lets a toast that is already open
 * slide away first, and gives a virtual keyboard time to hide, so the toast is not placed above it.
 */
const TOAST_OPEN_DELAY_MS = 350;

/**
 * A page change that follows another one within this time replaces it in the history instead of
 * adding to it, so that going back does not step through pages that were only passed through.
 */
const NAVIGATION_DWELL_TIME_MS = 2000;

const LANGUAGES_AVAILABLE: {[languageCode: string]: LanguageDef} = {
  af: {id: 'af', name: 'Afrikaans', dir: 'ltr'},
  am: {id: 'am', name: 'አማርኛ', dir: 'ltr'},
  ar: {id: 'ar', name: 'العربية', dir: 'rtl', supportId: 'ar'},
  az: {id: 'az', name: 'azərbaycan', dir: 'ltr'},
  bg: {id: 'bg', name: 'български', dir: 'ltr', supportId: 'bg'},
  bn: {id: 'bn', name: 'বাংলা', dir: 'ltr'},
  bs: {id: 'bs', name: 'bosanski', dir: 'ltr', supportId: 'bs'},
  ca: {id: 'ca', name: 'català', dir: 'ltr', supportId: 'ca'},
  cs: {id: 'cs', name: 'Čeština', dir: 'ltr', supportId: 'cs'},
  da: {id: 'da', name: 'Dansk', dir: 'ltr', supportId: 'da'},
  de: {id: 'de', name: 'Deutsch', dir: 'ltr', supportId: 'de'},
  el: {id: 'el', name: 'Ελληνικά', dir: 'ltr', supportId: 'el'},
  en: {id: 'en', name: 'English', dir: 'ltr', supportId: 'en_US'},
  'en-GB': {id: 'en-GB', name: 'English (United Kingdom)', dir: 'ltr'},
  es: {id: 'es', name: 'Español', dir: 'ltr', supportId: 'es'},
  'es-419': {
    id: 'es-419',
    name: 'Español (Latinoamérica)',
    dir: 'ltr',
    supportId: 'es',
  },
  et: {id: 'et', name: 'eesti', dir: 'ltr', supportId: 'et'},
  fa: {id: 'fa', name: 'فارسی', dir: 'rtl', supportId: 'fa'},
  fi: {id: 'fi', name: 'Suomi', dir: 'ltr', supportId: 'fi'},
  fil: {id: 'fil', name: 'Filipino', dir: 'ltr', supportId: 'tl'},
  fr: {id: 'fr', name: 'Français', dir: 'ltr', supportId: 'fr'},
  he: {id: 'he', name: 'עברית', dir: 'rtl', supportId: 'iw'},
  hi: {id: 'hi', name: 'हिन्दी', dir: 'ltr', supportId: 'hi'},
  hr: {id: 'hr', name: 'Hrvatski', dir: 'ltr', supportId: 'hr'},
  hu: {id: 'hu', name: 'magyar', dir: 'ltr', supportId: 'hu'},
  hy: {id: 'hy', name: 'հայերեն', dir: 'ltr', supportId: 'hy'},
  id: {id: 'id', name: 'Indonesia', dir: 'ltr', supportId: 'in'},
  is: {id: 'is', name: 'íslenska', dir: 'ltr'},
  it: {id: 'it', name: 'Italiano', dir: 'ltr', supportId: 'it'},
  ja: {id: 'ja', name: '日本語', dir: 'ltr', supportId: 'ja'},
  ka: {id: 'ka', name: 'ქართული', dir: 'ltr', supportId: 'ka'},
  kk: {id: 'kk', name: 'қазақ тілі', dir: 'ltr'},
  km: {id: 'km', name: 'ខ្មែរ', dir: 'ltr'},
  ko: {id: 'ko', name: '한국어', dir: 'ltr', supportId: 'ko'},
  lo: {id: 'lo', name: 'ລາວ', dir: 'ltr'},
  lt: {id: 'lt', name: 'lietuvių', dir: 'ltr', supportId: 'lt'},
  lv: {id: 'lv', name: 'latviešu', dir: 'ltr', supportId: 'lv'},
  mk: {id: 'mk', name: 'македонски', dir: 'ltr', supportId: 'mk'},
  mn: {id: 'mn', name: 'монгол', dir: 'ltr'},
  ms: {id: 'ms', name: 'Melayu', dir: 'ltr'},
  mr: {id: 'mr', name: 'मराठी', dir: 'ltr'},
  my: {id: 'my', name: 'မြန်မာ', dir: 'ltr'},
  ne: {id: 'ne', name: 'नेपाली', dir: 'ltr'},
  nl: {id: 'nl', name: 'Nederlands', dir: 'ltr', supportId: 'nl_NL'},
  no: {id: 'no', name: 'norsk', dir: 'ltr', supportId: 'no'},
  pl: {id: 'pl', name: 'polski', dir: 'ltr', supportId: 'pl'},
  'pt-BR': {
    id: 'pt-BR',
    name: 'Português (Brasil)',
    dir: 'ltr',
    supportId: 'pt_BR',
  },
  'pt-PT': {
    id: 'pt-PT',
    name: 'Português (Portugal)',
    dir: 'ltr',
    supportId: 'pt_BR',
  },
  ro: {id: 'ro', name: 'română', dir: 'ltr', supportId: 'ro'},
  ru: {id: 'ru', name: 'Русский', dir: 'ltr', supportId: 'ru'},
  si: {id: 'si', name: 'සිංහල', dir: 'ltr'},
  sk: {id: 'sk', name: 'Slovenčina', dir: 'ltr', supportId: 'sk'},
  sl: {id: 'sl', name: 'slovenščina', dir: 'ltr', supportId: 'sl'},
  sq: {id: 'sq', name: 'shqip', dir: 'ltr', supportId: 'sq'},
  sr: {id: 'sr', name: 'српски', dir: 'ltr', supportId: 'sr'},
  'sr-Latn': {id: 'sr-Latn', name: 'srpski (latinica)', dir: 'ltr'},
  sv: {id: 'sv', name: 'Svenska', dir: 'ltr', supportId: 'sv'},
  sw: {id: 'sw', name: 'Kiswahili', dir: 'ltr'},
  ta: {id: 'ta', name: 'தமிழ்', dir: 'ltr'},
  th: {id: 'th', name: 'ไทย', dir: 'ltr', supportId: 'th'},
  tr: {id: 'tr', name: 'Türkçe', dir: 'ltr', supportId: 'tr'},
  uk: {id: 'uk', name: 'Українська', dir: 'ltr', supportId: 'uk'},
  ur: {id: 'ur', name: 'اردو', dir: 'rtl', supportId: 'ur'},
  vi: {id: 'vi', name: 'Tiếng Việt', dir: 'ltr', supportId: 'vi'},
  'zh-CN': {
    id: 'zh-CN',
    name: '简体中文',
    dir: 'ltr',
    supportId: 'zh_CN',
  },
  'zh-TW': {
    id: 'zh-TW',
    name: '繁體中文',
    dir: 'ltr',
    supportId: 'zh_TW',
  },
};

/** The root element of the client, which lays out the header, the pages and the dialogs. */
@customElement('app-root')
export class AppRoot extends LitElement {
  readonly DEFAULT_PAGE = 'home';
  readonly LANGUAGES_AVAILABLE = LANGUAGES_AVAILABLE;

  @property({type: String}) appVersion = '';
  @property({type: String}) appBuild: string;
  @property({type: Object}) errorReporter: OutlineErrorReporter;
  @property({type: Array}) servers: ServerListItem[] = [];
  @property({type: String}) platform: string;
  @property({type: Boolean}) showAppearanceView = false;
  @property({type: String}) selectedAppearance: string;
  @property({type: Boolean}) darkMode = false;
  @property({type: String}) donateUrl = DONATE_URL;

  /** The code of the language the UI is displayed in. */
  @state() language = this.computeLanguage();
  /** The name of the page that is displayed, e.g. 'home'. */
  @state() page = '';
  @state() private localizer: i18n.Localizer = makeLocalizer(this.language);
  @state() private toastText = '';
  @state() private toastButtonText = '';
  @state() private isToastOpen = false;

  @query('#serversView') serversView: ServerList;
  @query('#contactView') contactView: ContactView;
  @query('#drawer') drawer: RootNavigation;
  @query('#addServerView') addServerView: AddAccessKeyDialog;
  @query('#errorDetailsView') errorDetailsView: ErrorDetailsDialog;
  @query('#privacyView') privacyView: PrivacyAcknowledgementDialog;
  @query('#autoConnectDialog') autoConnectDialog: AutoConnectDialog;
  @query('#toastUrl') private toastUrl: HTMLAnchorElement;

  /** The directory the app is served from, which ends with a slash. */
  private readonly rootPath = new URL('.', document.baseURI).href;
  private languageRequestId = 0;
  private lastNavigationTime = performance.now() - NAVIGATION_DWELL_TIME_MS;
  private toastHandler: (() => void) | null = null;
  private toastOpenTimer: ReturnType<typeof setTimeout> | undefined;
  private toastCloseTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly onLocationChanged = () => this.syncPageWithLocation();

  static styles = css`
    :host {
      --contact-view-gutter: 1.25rem;
      --contact-view-max-width: 400px;
      --light-green: #2fbea5;
      --dark-green: #263238;
      display: flex;
      flex-direction: column;
      font-family: var(--outline-font-family);
      color: var(--outline-text-color);
      background-color: var(--outline-background);
    }

    /* The header and the page are a plain flex column pinned to the
     * viewport. The header takes whatever height its content needs,
     * including the top safe-area inset it pads itself with, and the page
     * gets the rest. The dialogs and the drawer are siblings that overlay
     * it. */
    #layout {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
    }

    root-header {
      flex: none;
    }

    #pages {
      display: flex;
      flex: 1;
      /* Let the pages shrink to the space below the header. */
      min-height: 0;
      background-color: var(--outline-background);
      color: var(--outline-text-color);
    }

    /* Each page is its own scroll container, stretched to the pages area. */
    #pages > * {
      overflow-y: auto;
    }

    #pages > :not([selected]),
    #pages > [hidden] {
      display: none;
    }

    appearance-view {
      background-color: var(--outline-background);
      color: var(--outline-text-color);
    }

    #toast {
      align-items: center;
      background-color: var(--dark-green);
      bottom: 0;
      box-shadow: 0 2px 5px 0 rgba(0, 0, 0, 0.26);
      box-sizing: border-box;
      color: #f1f1f1;
      display: flex;
      font-size: 14px;
      inset-inline: 0;
      justify-content: space-between;
      min-height: 48px;
      padding: 16px 24px;
      position: fixed;
      transform: translateY(100%);
      transition:
        transform 0.2s,
        visibility 0.2s;
      visibility: hidden;
      z-index: 100;
    }

    #toast.open {
      transform: none;
      visibility: visible;
    }

    #toast md-text-button {
      --md-sys-color-primary: var(--light-green);
      flex: none;
      /* Prevent the button getting too close to the toast's text. */
      margin-inline-start: 12px;
      text-transform: uppercase;
    }
  `;

  connectedCallback() {
    super.connectedCallback();
    // A page is displayed by navigating to its name in the URL fragment, e.g. '#/about', which
    // lets the system's back button go to the previous page.
    window.addEventListener('hashchange', this.onLocationChanged);
    window.addEventListener('popstate', this.onLocationChanged);
    this.syncPageWithLocation();

    // Electron is the only shell without the Capacitor runtime global. Under
    // Capacitor `platform` stays unset, as it always has there: the Cordova
    // builds took it from `cordova.platformId`, which Capacitor never provided.
    // TODO: the 'ios' and 'osx' checks in this file therefore never match;
    // decide which of them the Capacitor apps should honour.
    if (!('Capacitor' in globalThis)) {
      this.platform = 'Electron';
    }

    void this.setLanguage(this.language);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('hashchange', this.onLocationChanged);
    window.removeEventListener('popstate', this.onLocationChanged);
    clearTimeout(this.toastOpenTimer);
    clearTimeout(this.toastCloseTimer);
  }

  render() {
    const pageTitleKey = this.page === 'home' ? '' : `${this.page}-page-title`;
    return html`
      <div id="layout">
        <root-header
          .localize=${this.localizer}
          title=${this.localizer(pageTitleKey)}
          .showBackButton=${this.page !== this.DEFAULT_PAGE}
          .showAddButton=${this.page === 'home'}
        ></root-header>

        <div id="pages">
          <servers-view
            id="serversView"
            ?selected=${this.page === 'home'}
            .darkMode=${this.darkMode}
            .servers=${this.servers}
            .localize=${this.localizer}
            .shouldShowAccessKeyWikiLink=${this.useAltAccessMessage}
            @add-server=${this.promptAddServer}
          ></servers-view>
          <contact-view
            id="contactView"
            ?selected=${this.page === 'contact'}
            .localize=${this.localizer}
            .errorReporter=${this.errorReporter}
            @success=${this.showContactSuccessToast}
            @error=${this.showContactErrorToast}
          ></contact-view>
          <about-view
            id="aboutView"
            ?selected=${this.page === 'about'}
            .darkMode=${this.darkMode}
            .localize=${this.localizer}
            .rootPath=${this.rootPath}
            .version=${this.appVersion}
            .build=${this.appBuild}
            .donateUrl=${this.donateUrl}
          ></about-view>
          <language-view
            id="languageView"
            ?selected=${this.page === 'language'}
            .selectedLanguageId=${this.language}
            .languages=${SORTED_LANGUAGES}
          ></language-view>
          <!-- Do not mirror licenses text, as it is not localized. -->
          <licenses-view
            id="licensesView"
            ?selected=${this.page === 'licenses'}
            dir="ltr"
            .localize=${this.localizer}
            .rootPath=${this.rootPath}
          ></licenses-view>
          <appearance-view
            id="appearanceView"
            ?selected=${this.page === 'appearance'}
            .selectedAppearance=${this.selectedAppearance}
            .localize=${this.localizer}
          ></appearance-view>
        </div>
      </div>

      <root-navigation
        id="drawer"
        .localize=${this.localizer}
        .showQuit=${this.platform === 'osx' || this.platform === 'Electron'}
        .dataCollectionPageUrl=${DATA_COLLECTION_URL}
        .showAppearanceView=${this.showAppearanceView}
        .donateUrl=${this.donateUrl}
      ></root-navigation>

      <add-access-key-dialog
        id="addServerView"
        .localize=${this.localizer}
      ></add-access-key-dialog>

      <error-details-dialog
        id="errorDetailsView"
        .localize=${this.localizer}
      ></error-details-dialog>

      <privacy-acknowledgement-dialog
        id="privacyView"
        .localize=${this.localizer}
        .privacyPageUrl=${DATA_COLLECTION_URL}
      ></privacy-acknowledgement-dialog>

      <auto-connect-dialog
        id="autoConnectDialog"
        .localize=${this.localizer}
      ></auto-connect-dialog>

      <div
        id="toast"
        class=${this.isToastOpen ? 'open' : ''}
        role="status"
        aria-live="polite"
      >
        <span>${this.toastText}</span>
        ${this.toastButtonText
          ? html`<md-text-button @click=${this.callToastHandler}
              >${this.toastButtonText}</md-text-button
            >`
          : nothing}
        <a hidden id="toastUrl"></a>
      </div>
    `;
  }

  /**
   * Returns the message with the given ID in the current language. Unlike the function that is
   * passed to the views, this one stays valid when the language changes.
   */
  readonly localize: i18n.Localizer = (messageId, ...params) =>
    this.localizer(messageId, ...params);

  /**
   * Loads the translations for a language and switches the UI to it.
   *
   * The requested language is merged on top of English, so that strings which have not been
   * translated yet are displayed in English instead of as raw message keys. Fires
   * `app-localize-resources-loaded` once the UI displays the language, or
   * `app-localize-resources-error` on failure.
   *
   * Only the most recent call takes effect: if another language is requested while this one is
   * still loading, this call is dropped without changing the UI or firing an event.
   *
   * @param languageCode The language code to switch to, e.g. 'en'.
   */
  async setLanguage(languageCode: string) {
    const requestId = ++this.languageRequestId;

    let english: Messages, translated: Messages;
    try {
      [english, translated] = await Promise.all([
        this.fetchMessages('en'),
        languageCode === 'en' ? {} : this.fetchMessages(languageCode),
      ]);
    } catch (e) {
      if (requestId !== this.languageRequestId) {
        return;
      }
      console.error(e);
      this.fire('app-localize-resources-error');
      return;
    }
    if (requestId !== this.languageRequestId) {
      return;
    }

    // The direction is applied with the language, not before the messages load, so the text and
    // its direction always belong to the same language.
    const direction = LANGUAGES_AVAILABLE[languageCode].dir;
    document.documentElement.setAttribute('dir', direction);

    this.language = languageCode;
    this.localizer = makeLocalizer(languageCode, {...english, ...translated});
    await this.updateComplete;
    this.drawer.align = direction === 'ltr' ? 'left' : 'right';
    this.fire('app-localize-resources-loaded');
  }

  openDrawer() {
    this.drawer.open = true;
  }

  closeDrawer() {
    this.drawer.open = false;
  }

  /**
   * Shows a message at the bottom of the window, which replaces the one that is displayed.
   *
   * @param text The message.
   * @param duration How long to show it, in milliseconds. `Infinity` keeps it open until the
   *     next toast replaces it.
   * @param buttonText The label of the toast's button. The toast has no button without it.
   * @param buttonHandler Called when the button is clicked.
   * @param buttonUrl Opened when the button is clicked, if there is no `buttonHandler`.
   */
  showToast(
    text: string,
    duration?: number,
    buttonText?: string,
    buttonHandler?: () => void,
    buttonUrl?: string
  ) {
    this.closeToast();
    this.toastOpenTimer = setTimeout(() => {
      this.toastText = text;
      this.toastButtonText = buttonText ?? '';
      this.toastHandler = null;
      if (buttonText) {
        this.toastHandler =
          buttonHandler ??
          (() => {
            this.toastUrl.href = buttonUrl;
            this.toastUrl.click();
          });
      }
      this.isToastOpen = true;
      const closeDelay = duration || DEFAULT_TOAST_DURATION_MS;
      if (Number.isFinite(closeDelay)) {
        this.toastCloseTimer = setTimeout(() => this.closeToast(), closeDelay);
      }
    }, TOAST_OPEN_DELAY_MS);
  }

  changePage(page: string) {
    if (this.page === page) {
      console.debug('already on page', page);
      return;
    }
    const now = performance.now();
    const url = `#/${page}`;
    if (now - this.lastNavigationTime < NAVIGATION_DWELL_TIME_MS) {
      history.replaceState({}, '', url);
    } else {
      history.pushState({}, '', url);
    }
    this.lastNavigationTime = now;
    this.page = page;

    this.drawer.open = false;
    this.contactView.reset();
  }

  showContactSuccessToast() {
    this.changePage(this.DEFAULT_PAGE);
    this.showToast(this.localize('feedback-thanks'));
  }

  showContactErrorToast() {
    this.showToast(this.localize('error-feedback-submission'));
  }

  showErrorDetails(errorDetails: string) {
    this.errorDetailsView.errorDetails = errorDetails;
    this.errorDetailsView.open = true;
  }

  promptAddServer() {
    this.addServerView.open = true;
  }

  /**
   * Fetches a translation file.
   *
   * @param languageCode The language code of the translation file to fetch, e.g. 'en'.
   * @return The messages of the file. Rejects when the file could not be loaded.
   */
  private fetchMessages(languageCode: string): Promise<Messages> {
    // fetch() is not used, because it cannot load file: URLs.
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('GET', `${this.rootPath}messages/${languageCode}.json`);
      request.responseType = 'json';
      request.onload = () => {
        if (request.response && typeof request.response === 'object') {
          resolve(request.response);
        } else {
          reject(
            new Error(`Failed to load resources for language ${languageCode}`)
          );
        }
      };
      request.onerror = () =>
        reject(
          new Error(`Failed to load resources for language ${languageCode}`)
        );
      request.send();
    });
  }

  /** Displays the page that the URL fragment names, which is the default page if it names none. */
  private syncPageWithLocation() {
    const pageFromLocation = /^#\/([^/]*)/.exec(location.hash)?.[1] ?? '';
    if (pageFromLocation === 'quit') {
      this.fire('QuitPressed');
    } else if (pageFromLocation) {
      this.page = pageFromLocation;
      return;
    }
    // No page in the URL fragment means that the app is just starting up. The fragment is
    // replaced rather than set, which would add an entry to the history: one would then have to
    // press Android's system back button twice instead of once to get out of the app.
    history.replaceState({}, '', `#/${this.DEFAULT_PAGE}`);
    this.page = this.DEFAULT_PAGE;
  }

  private closeToast() {
    clearTimeout(this.toastOpenTimer);
    clearTimeout(this.toastCloseTimer);
    this.isToastOpen = false;
  }

  private callToastHandler() {
    const handler = this.toastHandler;
    if (!handler) {
      console.error('No toast handler found');
      return;
    }
    // Close the toast and unbind the handler so there's no chance the
    // user can somehow trigger the same handler twice.
    this.closeToast();
    this.toastHandler = null;
    handler();
  }

  private computeLanguage(): string {
    const preferredLanguages = i18n.getBrowserLanguages();
    const overrideLanguage = localStorage.getItem('overrideLanguage');
    if (overrideLanguage) {
      preferredLanguages.unshift(new i18n.LanguageCode(overrideLanguage));
    }
    const matcher = new i18n.LanguageMatcher(
      i18n.languageList(Object.keys(LANGUAGES_AVAILABLE)),
      new i18n.LanguageCode(DEFAULT_LANGUAGE)
    );
    return matcher.getBestSupportedLanguage(preferredLanguages).string();
  }

  private get useAltAccessMessage(): boolean {
    // Hack to show an alternative message
    return this.language === 'fa' && this.platform !== 'ios';
  }

  private fire(eventName: string) {
    this.dispatchEvent(
      new CustomEvent(eventName, {bubbles: true, composed: true, detail: {}})
    );
  }
}

const SORTED_LANGUAGES = Object.values(LANGUAGES_AVAILABLE).sort((a, b) =>
  a.name > b.name ? 1 : -1
);

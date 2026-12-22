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

import '@material/mwc-list/mwc-list-item';
import '@material/mwc-select';

import type {Select} from '@material/mwc-select';

import {css, html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';

export type LanguageDef = {
  id: string;
  name: string;
  dir: 'ltr' | 'rtl';
};

/**
 * Lets the user choose the language of the app. Fires `SetLanguageRequested` with the
 * `languageCode` and `languageDir` of the language chosen.
 */
@customElement('outline-language-picker')
export class OutlineLanguagePicker extends LitElement {
  @property({type: String}) selectedLanguage = '';
  @property({type: Array}) languages: LanguageDef[] = [];

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        mwc-select {
          --mdc-select-fill-color: transparent;
          --mdc-select-ink-color: var(--medium-gray);
          --mdc-select-dropdown-icon-color: var(--medium-gray);
          --mdc-select-idle-line-color: var(--medium-gray);
          --mdc-select-hover-line-color: var(--light-gray);
          --mdc-typography-subtitle1-font-size: 14px;
          width: 100%;
        }
        mwc-list-item {
          --mdc-typography-subtitle1-font-size: 16px;
        }
        mwc-list-item[selected] {
          color: var(--primary-green);
        }
        /* The check mark is not an element, because mwc-select displays the text content of the
           selected item. */
        mwc-list-item[selected]::after {
          content: 'check';
          font-family: 'Material Icons';
          font-size: 24px;
          margin-inline-start: auto;
          padding-inline-start: 16px;
        }
      `,
    ];
  }

  render() {
    return html`
      <mwc-select
        fixedMenuPosition
        naturalMenuWidth
        .value=${this.selectedLanguage}
        @selected=${this.languageChanged}
      >
        ${this.languages.map(
          language =>
            html`<mwc-list-item
              value=${language.id}
              ?selected=${language.id === this.selectedLanguage}
            >
              ${language.name}
            </mwc-list-item>`
        )}
      </mwc-select>
    `;
  }

  private languageChanged(event: Event) {
    const languageCode = (event.target as Select).value;
    // The event is also fired when the selected language is set from the property.
    if (!languageCode || languageCode === this.selectedLanguage) {
      return;
    }
    const languageDir = this.languages.find(
      lang => lang.id === languageCode
    ).dir;

    const params = {
      bubbles: true,
      composed: true,
      detail: {languageCode, languageDir},
    };
    const customEvent = new CustomEvent('SetLanguageRequested', params);
    this.dispatchEvent(customEvent);
  }
}

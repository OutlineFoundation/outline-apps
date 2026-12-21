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

import '@material/web/icon/icon.js';
import '@material/web/select/filled-select.js';
import '@material/web/select/select-option.js';

import type {MdFilledSelect} from '@material/web/select/filled-select.js';

import {css, html, LitElement, nothing} from 'lit';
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
        md-filled-select {
          --md-filled-select-text-field-container-color: transparent;
          --md-sys-color-on-surface: var(--medium-gray);
          --md-sys-color-on-surface-variant: var(--medium-gray);
          --md-filled-select-text-field-hover-active-indicator-color: var(
            --light-gray
          );
          --md-filled-select-text-field-input-text-size: 14px;
          width: 100%;
        }
        /* The list of languages is taller than the window. */
        md-filled-select::part(menu) {
          max-height: min(400px, 60vh);
        }
        md-select-option[selected] {
          --md-menu-item-selected-container-color: transparent;
          --md-menu-item-selected-label-text-color: var(--primary-green);
          color: var(--primary-green);
        }
      `,
    ];
  }

  render() {
    return html`
      <md-filled-select
        menu-positioning="popover"
        .value=${this.selectedLanguage}
        @change=${this.languageChanged}
      >
        ${this.languages.map(
          language =>
            html`<md-select-option
              value=${language.id}
              ?selected=${language.id === this.selectedLanguage}
              ><div slot="headline">${language.name}</div>
              ${language.id === this.selectedLanguage
                ? html`<md-icon slot="end">check</md-icon>`
                : nothing}</md-select-option
            >`
        )}
      </md-filled-select>
    `;
  }

  private languageChanged(event: Event) {
    const languageCode = (event.target as MdFilledSelect).value;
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

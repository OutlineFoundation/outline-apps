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
import {customElement, property, query} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

@customElement('outline-about-dialog')
export class OutlineAboutDialog extends LitElement {
  @property({attribute: false}) localize: Localizer;
  @property({type: String}) outlineVersion: string;
  @property({type: String}) donateUrl: string;

  @query('#dialog') private dialog: HTMLDialogElement;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        #dialog {
          width: 80%;
          text-align: center;
        }

        #outlineLogo {
          height: 100px;
          margin-top: 20px;
        }

        p {
          margin: 20px 0 0 0;
          text-align: start;
        }

        #version {
          font-weight: bold;
          margin: 0;
          text-align: center;
        }

        a {
          color: #00ac9b;
        }
      `,
    ];
  }

  render() {
    return html`
      <dialog id="dialog" @cancel=${(e: Event) => e.preventDefault()}>
        <div>
          <img id="outlineLogo" src="images/manager-about-logo2x.png" />
        </div>
        <p id="version">
          ${unsafeHTML(
            this.localize('about-version', 'version', this.outlineVersion)
          )}
        </p>
        <p>
          ${unsafeHTML(
            this.localize(
              'about-outline',
              'shadowsocksUrl',
              'https://shadowsocks.org',
              'gitHubUrl',
              'https://github.com/orgs/OutlineFoundation/repositories?q=outline',
              'redditUrl',
              'https://www.reddit.com/r/outlinevpn',
              'mediumUrl',
              'https://medium.com/jigsaw'
            )
          )}
        </p>
        <p id="donate">
          ${this.localize('donate-prompt')}
          <a href=${this.donateUrl}>${this.localize('nav-donate')}</a>
        </p>
        <div class="buttons">
          <md-text-button @click=${() => this.dialog.close()}
            >${this.localize('close')}</md-text-button
          >
        </div>
      </dialog>
    `;
  }

  open() {
    this.dialog.showModal();
  }
}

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
import '@material/web/button/text-button.js';

import * as clipboard from 'clipboard-polyfill';
import {css, html, LitElement, PropertyValues} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

@customElement('outline-share-dialog')
export class OutlineShareDialog extends LitElement {
  @property({attribute: false}) localize: Localizer;

  @state() private isInvitationCopied = false;
  @state() private isAccessKeyCopied = false;

  @query('#dialog') private dialog: HTMLDialogElement;
  @query('#selectableInviteText') private selectableInviteText: HTMLElement;
  @query('#selectableAccessKey') private selectableAccessKey: HTMLElement;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        a {
          color: #009485;
        }
        #dialog {
          flex-flow: column nowrap;
          width: 100%;
          padding: 24px;
        }
        #dialog[open] {
          display: flex;
        }
        #dialog-header {
          text-align: start;
          margin: 0 0 18px 0;
          padding: 0;
        }
        #dialog-header h3 {
          font-size: 18px;
          color: rgba(0, 0, 0, 0.87);
          opacity: 0.87;
          line-height: 24px;
          padding: 0;
        }
        #dialog-header p {
          font-size: 14px;
          color: rgba(0, 0, 0, 0.54);
          line-height: 20px;
          max-width: 85%;
          margin: 0;
        }
        #selectableInviteText {
          height: 144px;
        }
        #selectableInviteText,
        #selectableAccessKey {
          overflow: auto;
          background-color: #eceff1;
          border-radius: 2px;
          margin: 0;
          padding: 18px;
          font-size: 12px;
          line-height: 18px;
          -webkit-text-size-adjust: 100%;
        }
        #selectableInviteText p {
          color: black;
          padding: 0;
          margin-top: 0;
          margin-bottom: 14px;
        }
        #selectableInviteText a {
          text-decoration: underline;
          color: #009485;
          font-weight: 500;
          border: none;
        }
        #selectableAccessKey pre {
          white-space: normal;
        }
        #copyInvitationIndicator,
        #copyAccessKeyIndicator {
          text-align: center;
          color: rgba(0, 0, 0, 0.54);
          margin: 0;
          padding: 0;
        }
        .button-row {
          display: flex;
          justify-content: space-between;
          margin: 24px 0;
          padding: 0;
        }
        .button-row md-text-button,
        .button-row md-filled-button {
          letter-spacing: 0.62px;
        }
        .copy-button {
          --md-sys-color-primary: #263238;
          --md-sys-color-on-primary: #f1f2f3;
        }
        #doneButton {
          --md-sys-color-primary: #009485;
        }
      `,
    ];
  }

  render() {
    return html`
      <dialog id="dialog" @cancel=${(e: Event) => e.preventDefault()}>
        <div id="dialog-header">
          <h3>${this.localize('share-title')}</h3>
          <p>
            ${unsafeHTML(
              this.localize(
                'share-description',
                'openLink',
                '<a href=https://securityplanner.org/#/all-recommendations>',
                'closeLink',
                '</a>'
              )
            )}
          </p>
        </div>
        <!-- The content of the editable elements is set in open(), because Lit can't keep track
             of content that the user edits. -->
        <div contenteditable id="selectableInviteText"></div>
        <div id="copyInvitationIndicator" ?hidden=${!this.isInvitationCopied}>
          ${this.localize('share-invite-copied')}
        </div>
        <div class="button-row">
          <md-filled-button class="copy-button" @click=${this.copyInvite}
            >${this.localize('share-invite-copy')}</md-filled-button
          >
        </div>

        <div contenteditable id="selectableAccessKey"></div>
        <div id="copyAccessKeyIndicator" ?hidden=${!this.isAccessKeyCopied}>
          ${this.localize('share-invite-access-key-copied')}
        </div>
        <div class="button-row">
          <md-filled-button class="copy-button" @click=${this.copyAccessKey}
            >${this.localize('share-invite-copy-access-key')}</md-filled-button
          >
          <md-text-button id="doneButton" @click=${() => this.dialog.close()}
            >${this.localize('done')}</md-text-button
          >
        </div>
      </dialog>
    `;
  }

  protected updated(changedProperties: PropertyValues<this>) {
    if (changedProperties.has('localize') && !this.dialog.open) {
      this.resetInviteText();
    }
  }

  open(accessKey: string) {
    this.resetInviteText();

    const link = document.createElement('a');
    link.href = accessKey;
    link.textContent = accessKey;
    const pre = document.createElement('pre');
    pre.appendChild(link);
    this.selectableAccessKey.replaceChildren(pre);

    this.isInvitationCopied = false;
    this.isAccessKeyCopied = false;
    this.dialog.showModal();
  }

  private resetInviteText() {
    this.selectableInviteText.innerHTML = this.localize('share-invite-html');
  }

  private copyInvite() {
    this.copyContent(this.selectableInviteText);
    this.isInvitationCopied = true;
  }

  private copyAccessKey() {
    this.copyContent(this.selectableAccessKey);
    this.isAccessKeyCopied = true;
  }

  private copyContent(element: HTMLElement) {
    const dt = new clipboard.DT();
    dt.setData('text/plain', element.innerText);
    dt.setData('text/html', element.innerHTML);
    void clipboard.write(dt);
  }
}

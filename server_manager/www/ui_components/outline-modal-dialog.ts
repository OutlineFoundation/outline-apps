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
import {customElement, query, state} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';

@customElement('outline-modal-dialog')
export class OutlineModalDialog extends LitElement {
  @state() private dialogTitle = '';
  @state() private text = '';
  @state() private buttons: string[] = [];

  @query('#dialog') private dialog: HTMLDialogElement;

  private fulfill: (buttonIndex: number) => void;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        h3 {
          margin-bottom: 0;
        }
        md-text-button {
          --md-sys-color-primary: var(--primary-green);
        }
      `,
    ];
  }

  render() {
    return html`
      <dialog id="dialog" @cancel=${(e: Event) => e.preventDefault()}>
        <h3 ?hidden=${!this.dialogTitle}>${this.dialogTitle}</h3>
        <div>${this.text}</div>
        <p class="buttons">
          ${this.buttons.map(
            (button, index) =>
              html`<md-text-button @click=${() => this.buttonTapped(index)}
                >${button}</md-text-button
              >`
          )}
        </p>
      </dialog>
    `;
  }

  /** @returns A Promise which fulfills with the index of the button clicked. */
  open(title: string, text: string, buttons: string[]): Promise<number> {
    this.dialogTitle = title;
    this.text = text;
    this.buttons = buttons;
    if (!this.dialog.open) {
      this.dialog.showModal();
    }
    return new Promise(fulfill => {
      this.fulfill = fulfill;
    });
  }

  close() {
    this.dialog.close();
  }

  private buttonTapped(index: number) {
    this.dialog.close();
    if (!this.fulfill) {
      console.error('outline-modal-dialog: this.fulfill not defined');
      return;
    }
    this.fulfill(index);
  }
}

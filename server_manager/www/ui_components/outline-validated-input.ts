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

import '@material/web/button/filled-button.js';
import '@material/web/button/text-button.js';
import '@material/web/textfield/filled-text-field.js';

import type {MdFilledTextField} from '@material/web/textfield/filled-text-field.js';

import {css, html, LitElement} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import {restrictInputCharacters} from './input_filter';
import {SERVER_SETTINGS_INPUT_STYLES} from './outline-server-settings-styles';
import type {Localizer} from '../localization';

/**
 * A text field for a setting that is validated and saved by the app.
 *
 * When the user saves a new value, it fires the event named by `event` with
 * `{validatedInput, ui}`. The listener must then call `enterSavedState()` or `enterErrorState()`
 * on `ui`, which is this element.
 */
@customElement('outline-validated-input')
export class OutlineValidatedInput extends LitElement {
  // Properties affecting the whole element
  @property({type: Boolean}) editable = false;
  @property({type: Boolean}) visible = false;
  // Properties affecting the input
  @property({type: String}) label: string = null;
  /** A pattern that matches a single character that the user may enter. */
  @property({type: String}) allowedPattern = '.';
  @property({type: Number}) maxLength = -1;
  @property() value: string | number = null;
  /**
   * Returns the error message to display for a value, or the empty string if it is valid.
   * Server-side validation errors are displayed with `enterErrorState()` instead.
   */
  @property({attribute: false}) clientSideValidator: (value: string) => string =
    () => '';
  // Other properties
  /** The name of the event to fire when the user saves a new value. */
  @property({type: String}) event: string = null;
  @property({attribute: false}) localize: Localizer;

  @state() private showButtons = false;
  @state() private isSaving = false;
  @state() private isInvalid = false;

  @query('#input') private input: MdFilledTextField;

  static get styles() {
    return [
      COMMON_STYLES,
      SERVER_SETTINGS_INPUT_STYLES,
      css`
        #container {
          display: flex;
          justify-content: space-between;
          align-items: center;
          max-width: 545px;
        }

        md-filled-text-field {
          width: 60%;
        }

        md-text-button,
        md-filled-button {
          --md-text-button-disabled-label-text-color: rgba(255, 255, 255, 0.3);
          --md-text-button-disabled-label-text-opacity: 1;
          --md-filled-button-disabled-label-text-color: rgba(
            255,
            255,
            255,
            0.3
          );
          --md-filled-button-disabled-label-text-opacity: 1;
          min-width: 83px;
        }

        #saveButton {
          --md-sys-color-primary: var(--primary-green);
          --md-sys-color-on-primary: #fff;
          --md-filled-button-disabled-container-color: rgba(
            255,
            255,
            255,
            0.12
          );
          --md-filled-button-disabled-container-opacity: 1;
        }

        #cancelButton {
          --md-sys-color-primary: #fff;
        }
      `,
    ];
  }

  render() {
    return html`
      <div id="container" ?hidden=${!this.visible}>
        <!-- We use focus instead of click to handle the case where text is selected but the click event isn't fired. -->
        <md-filled-text-field
          id="input"
          class=${this.editable ? '' : 'readonly'}
          ?readOnly=${!this.editable || this.isSaving}
          .value=${String(this.value ?? '')}
          label=${this.label}
          maxLength=${this.maxLength}
          @beforeinput=${restrictInputCharacters(
            new RegExp(this.allowedPattern)
          )}
          @focus=${this.enterEditingState}
          @keyup=${this.onKeyUp}
        >
        </md-filled-text-field>
        <md-text-button
          id="cancelButton"
          ?hidden=${!this.showButtons}
          ?disabled=${this.isSaving}
          @click=${this.cancel}
        >
          ${this.localize('cancel')}
        </md-text-button>
        <md-filled-button
          id="saveButton"
          ?hidden=${!this.showButtons}
          ?disabled=${this.isSaving || this.isInvalid}
          @click=${this.save}
        >
          ${this.localize('save')}
        </md-filled-button>
      </div>
    `;
  }

  /** Displays `message` as the error of the input, or clears the error if it is empty. */
  private setError(message: string) {
    this.isInvalid = Boolean(message);
    this.input.error = this.isInvalid;
    this.input.errorText = message;
  }

  private onKeyUp(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      this.cancel();
      this.input.blur();
      return;
    } else if (e.key === 'Enter') {
      if (!this.isInvalid) {
        this.save();
        this.input.blur();
      }
      return;
    }
    this.setError(this.clientSideValidator(this.input.value));
  }

  private cancel() {
    this.input.value = String(this.value ?? '');
    this.setError('');
    this.showButtons = false;
  }

  private save() {
    const value = this.input.value;
    if (value === String(this.value ?? '')) {
      this.cancel();
      return;
    }
    this.isSaving = true;
    this.setError('');

    // We use this heuristic to avoid having to pass a constructor as an attribute
    const numberValue = Number(value);
    const typedValue = Number.isNaN(numberValue) ? value : numberValue;

    this.dispatchEvent(
      new CustomEvent(this.event, {
        bubbles: true,
        composed: true,
        detail: {validatedInput: typedValue, ui: this},
      })
    );
  }

  private enterEditingState() {
    if (!this.editable || this.isSaving) {
      return;
    }
    this.showButtons = true;
  }

  /** Call when the value that was requested to be saved has been saved. */
  enterSavedState() {
    this.value = this.input.value;
    this.showButtons = false;
    this.isSaving = false;
  }

  /** Call when the value that was requested to be saved could not be saved. */
  enterErrorState(message: string) {
    this.isSaving = false;
    this.setError(message);
    this.input.focus();
  }
}

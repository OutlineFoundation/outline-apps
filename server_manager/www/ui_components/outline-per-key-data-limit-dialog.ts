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
import '@material/web/checkbox/checkbox.js';
import '@material/web/icon/icon.js';
import '@material/web/select/filled-select.js';
import '@material/web/select/select-option.js';
import '@material/web/textfield/filled-text-field.js';

import type {MdCheckbox} from '@material/web/checkbox/checkbox.js';
import type {MdFilledSelect} from '@material/web/select/filled-select.js';
import type {MdFilledTextField} from '@material/web/textfield/filled-text-field.js';

import {css, html, LitElement} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import {restrictInputCharacters} from './input_filter';
import {
  bytesToDisplayDataAmount,
  DisplayDataAmount,
  displayDataAmountToBytes,
  formatBytesParts,
} from '../data_formatting';
import type {Localizer} from '../localization';

@customElement('outline-per-key-data-limit-dialog')
export class OutlinePerKeyDataLimitDialog extends LitElement {
  static get styles() {
    return [
      COMMON_STYLES,
      css`
        #container {
          width: 100%;
        }

        #dataLimitIcon {
          /* Split the padding evenly between the icon and the section to be bidirectional. */
          padding: 0 12px;
        }

        #headerSection {
          align-items: center;
          display: flex;
          flex-direction: row;
          padding: 0 12px;
        }

        #headerSection h3 {
          font-size: 18px;
          font-weight: 500;
          color: rgba(0, 0, 0, 0.87);
          line-height: 24px;
        }

        #menuSection {
          flex: 1;
          padding: 0 78px;
          margin-top: 10px;
        }

        #buttonsSection {
          margin-top: 10px;
          display: flex;
          flex-direction: row-reverse;
          gap: 8px;
        }

        #save {
          --md-sys-color-primary: var(--primary-green);
          --md-sys-color-on-primary: #fff;
          --md-filled-button-disabled-container-color: rgba(0, 0, 0, 0.13);
          --md-filled-button-disabled-container-opacity: 1;
          --md-text-button-disabled-label-text-color: var(--dark-gray);
          --md-text-button-disabled-label-text-opacity: 1;
          --md-filled-button-disabled-label-text-color: var(--dark-gray);
          --md-filled-button-disabled-label-text-opacity: 1;
        }

        #menu {
          align-items: flex-start;
          display: flex;
          flex-flow: row nowrap;
          gap: 10px;
        }

        md-filled-text-field,
        md-filled-select {
          --md-filled-text-field-container-color: transparent;
          --md-filled-select-text-field-container-color: transparent;
        }

        #dataLimitInput {
          width: 120px;
        }

        #unitsDropdown {
          width: 100px;
        }

        .checkbox-label {
          align-items: center;
          cursor: pointer;
          display: flex;
        }

        md-checkbox {
          --md-sys-color-primary: var(--primary-green);
          --md-sys-color-on-surface: var(--dark-gray);
          --md-sys-color-on-surface-variant: var(--dark-gray);
          margin: 11px;
          /* Room for the focus ring, which is wider than the box. */
          margin-inline-end: 16px;
        }
      `,
    ];
  }

  /**
   * @member _keyName The displayed name of the UI access key representing the key we're working on.
   */
  @state() _keyName = '';
  /**
   * @member _activeDataLimitBytes The data limit, if it exists, on the access key we're working on.
   */
  @state() _initialDataLimitBytes: number = undefined;
  /**
   * @member _showDataLimit Whether the menu for inputting the data limit should be shown.
   * Controlled by the checkbox.
   */
  @state() _showDataLimit = false;
  /**
   * @member _enableSave Whether the save button is enabled.  Controlled by the validator on the
   * input.
   */
  @state() _enableSave = false;

  /**
   * @member language The ISO 3166-1 alpha-2 language code used for i18n.
   */
  @property({type: String}) language = '';
  @property({attribute: false}) localize: Localizer;

  private _onDataLimitSet?: OnSetDataLimitHandler;
  private _onDataLimitRemoved?: OnRemoveDataLimitHandler;

  override render() {
    return html`
      <dialog id="container" @close=${this._onDialogClosed}>
        <div id="headerSection">
          <md-icon id="dataLimitIcon">perm_data_setting</md-icon>
          <h3>
            ${this.localize(
              'per-key-data-limit-dialog-title',
              'keyName',
              this._keyName
            )}
          </h3>
        </div>
        <div id="menuSection">
          <label class="checkbox-label">
            <md-checkbox
              .checked=${this._showDataLimit}
              @change=${this._setCustomLimitChanged}
            ></md-checkbox>
            ${this.localize('per-key-data-limit-dialog-set-custom')}
          </label>
          ${this._showDataLimit ? this.renderDataLimit() : ''}
        </div>
        <div id="buttonsSection">
          <md-filled-button
            id="save"
            ?disabled=${!this._enableSave}
            @click=${this._onSaveButtonTapped}
            >${this.localize('save')}</md-filled-button
          >
          <md-text-button @click=${this.close}
            >${this.localize('cancel')}</md-text-button
          >
        </div>
      </dialog>
    `;
  }

  private renderDataLimit() {
    return html`
      <div id="menu">
        <!-- This input doesn't work for languages which don't use decimal points or Arabic numerals
           but it's difficult to accept internationalized inputs.  -->
        <md-filled-text-field
          id="dataLimitInput"
          label=${this.localize('data-limit')}
          pattern="[0-9]+(\\.[0-9]*)?"
          .value=${this._initialValue()}
          @beforeinput=${restrictInputCharacters(/[0-9.]/)}
          @keyup=${this._setSaveButtonDisabledState}
        >
        </md-filled-text-field>
        <md-filled-select
          id="unitsDropdown"
          menu-positioning="popover"
          .value=${this._initialUnit()}
        >
          <md-select-option value="GB"
            ><div slot="headline">
              ${this._getInternationalizedUnit(1000000000)}
            </div></md-select-option
          >
          <md-select-option value="MB"
            ><div slot="headline">
              ${this._getInternationalizedUnit(1000000)}
            </div></md-select-option
          >
        </md-filled-select>
      </div>
    `;
  }

  private _queryAs<T extends HTMLElement>(selector: string): T {
    return this.shadowRoot.querySelector(selector) as T;
  }

  private get _dialog(): HTMLDialogElement {
    return this._queryAs<HTMLDialogElement>('#container');
  }

  private get _input(): MdFilledTextField {
    return this._queryAs<MdFilledTextField>('#dataLimitInput');
  }

  private _dataLimitValue() {
    return Number(this._input?.value) ?? 0;
  }

  private _dataLimitUnit(): 'GB' | 'MB' {
    return this._queryAs<MdFilledSelect>('#unitsDropdown').value as 'GB' | 'MB';
  }

  private _getInternationalizedUnit(bytes: number) {
    return formatBytesParts(bytes, this.language).unit;
  }

  private _initialUnit(): 'GB' | 'MB' {
    return bytesToDisplayDataAmount(this._initialDataLimitBytes)?.unit || 'GB';
  }

  private _initialValue() {
    return (
      bytesToDisplayDataAmount(this._initialDataLimitBytes)?.value.toString() ||
      ''
    );
  }

  private async _setCustomLimitChanged(event: Event) {
    this._showDataLimit = (event.target as MdCheckbox).checked;
    if (this._showDataLimit) {
      await this.updateComplete;
      this._input?.focus();
    }
  }

  private _setSaveButtonDisabledState() {
    const isValid = this._input?.checkValidity() ?? true;
    if (this._input) {
      this._input.error = !isValid;
    }
    this._enableSave = isValid;
  }

  private async _onSaveButtonTapped() {
    const change = this._dataLimitChange();
    if (change === Change.UNCHANGED) {
      return;
    }
    const result =
      change === Change.SET
        ? await this._onDataLimitSet(
            displayDataAmountToBytes(this.inputDataLimit())
          )
        : await this._onDataLimitRemoved();
    if (result) {
      this.close();
    }
  }

  /**
   * Calculates what type of change, or none at all, the user made.
   */
  private _dataLimitChange(): Change {
    if (this._showDataLimit) {
      if (this._initialDataLimitBytes === undefined) {
        // The user must have clicked the checkbox and input a limit.
        return Change.SET;
      }
      const inputLimit = displayDataAmountToBytes(this.inputDataLimit());
      if (inputLimit !== this._initialDataLimitBytes) {
        return Change.SET;
      }
      return Change.UNCHANGED;
    }
    if (this._initialDataLimitBytes !== undefined) {
      // The user must have unchecked the checkbox.
      return Change.REMOVED;
    }
    return Change.UNCHANGED;
  }

  /**
   * The current data limit as input by the user, but not necessarily as saved.
   */
  public inputDataLimit(): DisplayDataAmount {
    return this._showDataLimit
      ? {unit: this._dataLimitUnit(), value: this._dataLimitValue()}
      : null;
  }

  /**
   * Opens the dialog to display data limit information about the given key.
   *
   * @param keyName - The displayed name of the access key.
   * @param keyDataLimit - The display data limit of the access key, or undefined.
   * @param serverDefaultLimit - The default data limit for the server, or undefined if there is
   *     none.
   * @param language - The app's current language
   * @param onDataLimitSet - Callback for when a data limit is imposed.  Must return whether or not
   *    the data limit was set successfully.  Must not throw or change the dialog's state.
   * @param onDataLimitRemoved - Callback for when a data limit is removed.  Must return whether or
   *    not the data limit was removed successfully.  Must not throw or change the dialog's state.
   */
  public async open(
    keyName: string,
    keyLimitBytes: number,
    onDataLimitSet: OnSetDataLimitHandler,
    onDataLimitRemoved: OnRemoveDataLimitHandler
  ) {
    this._keyName = keyName;
    this._initialDataLimitBytes = keyLimitBytes;
    this._showDataLimit = this._initialDataLimitBytes !== undefined;
    this._onDataLimitSet = onDataLimitSet;
    this._onDataLimitRemoved = onDataLimitRemoved;
    this._dialog.showModal();

    await this.updateComplete;
    // The value binding does not reset what the user typed the last time the dialog was open.
    if (this._input) {
      this._input.value = this._initialValue();
      this._queryAs<MdFilledSelect>('#unitsDropdown').value =
        this._initialUnit();
    }
    this._setSaveButtonDisabledState();
  }

  private _onDialogClosed() {
    delete this._onDataLimitSet;
    delete this._onDataLimitRemoved;
  }

  /**
   * Closes the dialog.
   */
  public close() {
    this._dialog.close();
  }
}

enum Change {
  SET, // A data limit was added or the existing data limit changed
  REMOVED, // The data limit for the key was removed
  UNCHANGED, // No functional change happened.
}

type OnSetDataLimitHandler = (dataLimitBytes: number) => Promise<boolean>;
type OnRemoveDataLimitHandler = () => Promise<boolean>;

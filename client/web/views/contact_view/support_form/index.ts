/**
 * Copyright 2023 The Outline Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {MdFilledTextField} from '@material/web/all.js';

import {Localizer} from '@outline/infrastructure/i18n';
import {html, css, LitElement, PropertyValues} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {live} from 'lit/directives/live.js';
import {createRef, Ref, ref} from 'lit/directives/ref.js';

/** Interface for tracking form data. */
export declare interface FormValues {
  email?: string;
  description: string;
}

@customElement('support-form')
export class SupportForm extends LitElement {
  static styles = [
    css`
      :host {
        --md-sys-color-primary: var(--outline-primary);
        --md-sys-color-on-surface: var(--outline-text-color);
        --md-sys-color-surface: var(--outline-card-background);
        --md-sys-color-error: var(--outline-error);

        font-family: var(--outline-font-family);
        width: 100%;
        color: var(--outline-text-color);
      }

      md-filled-text-field {
        --md-filled-text-field-container-color: var(--outline-input-bg);
        --md-filled-text-field-input-text-color: var(--outline-text-color);
        --md-filled-text-field-label-text-color: var(--outline-label-color);
        --md-filled-text-field-hover-label-text-color: var(
          --outline-label-color
        );
        --md-filled-text-field-disabled-container-color: var(
          --outline-input-bg
        );
        --md-filled-text-field-disabled-container-opacity: 1;
        --md-filled-text-field-disabled-input-text-color: var(
          --outline-label-color
        );
        --md-filled-text-field-disabled-input-text-opacity: 1;

        display: flex;
        margin: var(--outline-slim-gutter) 0;
        resize: none;
      }

      md-text-button {
        --md-text-button-container-height: 36px;
        --md-text-button-container-shape: 4px;
        --md-text-button-label-text-color: var(--outline-primary);
      }

      .actions {
        display: flex;
        justify-content: end;
        text-transform: uppercase;
      }
    `,
  ];

  /** The default maximum character length of input fields. */
  private static readonly DEFAULT_MAX_LENGTH_INPUT = 225;
  /** The maximum character length of the "Description" field. */
  private static readonly MAX_LENGTH_DESCRIPTION = 131072;
  /** The number of visible text lines for the "Description" field. */
  private static readonly MAX_ROWS_DESCRIPTION = 5;

  @property({type: Object}) localize: Localizer = msg => msg;
  @property({type: Boolean}) disabled = false;
  @property({type: Object}) values: Partial<FormValues> = {};

  private readonly formRef: Ref<HTMLFormElement> = createRef();
  @state() valid = false;

  override updated(changedProperties: PropertyValues<this>) {
    super.updated(changedProperties);

    if (changedProperties.has('values')) {
      queueMicrotask(() => {
        // New values mean a fresh form: drop any error left over from the
        // previous ones.
        for (const field of this.fields) {
          field.error = false;
        }
        this.checkFormValidity();
      });
    }
  }

  private get fields(): MdFilledTextField[] {
    return Array.from(
      this.formRef.value?.querySelectorAll<MdFilledTextField>('*[name]') ?? []
    );
  }

  /** Checks the entire form's validity state. */
  private checkFormValidity() {
    // The form ref is unset while the element is disconnected (e.g. when the
    // host swaps the form out for a progress spinner during submission), but a
    // queued validity check may still fire. Bail out rather than throwing.
    if (!this.formRef.value) {
      return;
    }
    this.valid = this.fields.every(field => field.validity.valid);
  }

  /**
   * Shows the error state of the field that triggered the event if its value
   * is invalid, and clears it otherwise.
   */
  private reportFieldValidity(e: Event) {
    const field = e.target as MdFilledTextField;
    field.error = !field.validity.valid;
    this.checkFormValidity();
  }

  /** Cancels the form. */
  private cancel(e: PointerEvent) {
    e.stopPropagation();

    const event = new CustomEvent<boolean>('cancel', {detail: true});
    this.dispatchEvent(event);
  }

  /** Submits the form. */
  private submit(e: PointerEvent) {
    e.preventDefault();
    e.stopPropagation();

    const event = new CustomEvent<boolean>('submit', {detail: true});
    this.dispatchEvent(event);
  }

  private handleInput(e: InputEvent) {
    const target = e.target as HTMLInputElement;
    const key = target.name as keyof FormValues;
    if (target instanceof MdFilledTextField) {
      const {value} = target;
      (this.values as Record<string, string>)[key] = value;
    } else {
      throw new Error(`Cannot handle unknown form field: ${key}`);
    }
    this.checkFormValidity();
  }

  render() {
    return html`
      <form ${ref(this.formRef)} @submit=${this.submit}>
        <md-filled-text-field
          name="email"
          type="email"
          .label=${this.localize('support-form-email')}
          .value=${live(this.values.email ?? '')}
          .maxLength=${SupportForm.DEFAULT_MAX_LENGTH_INPUT}
          .errorText=${this.localize('support-form-email-invalid')}
          .disabled=${this.disabled}
          @input=${(e: InputEvent) => {
            this.handleInput(e);
            this.reportFieldValidity(e);
          }}
          @blur=${this.reportFieldValidity}
        ></md-filled-text-field>

        <md-filled-text-field
          name="description"
          type="textarea"
          .label=${this.localize('support-form-description')}
          .value=${live(this.values.description ?? '')}
          .rows=${SupportForm.MAX_ROWS_DESCRIPTION}
          .maxLength=${SupportForm.MAX_LENGTH_DESCRIPTION}
          .disabled=${this.disabled}
          required
          @input=${this.handleInput}
          @blur=${this.reportFieldValidity}
        >
        </md-filled-text-field>

        <span class="actions">
          <md-text-button
            type="button"
            .disabled=${this.disabled}
            @click=${this.cancel}
            >${this.localize('cancel')}</md-text-button
          >
          <md-text-button
            type="submit"
            .disabled=${!this.valid || this.disabled}
            @click=${this.submit}
            >${this.localize('submit')}</md-text-button
          >
        </span>
      </form>
    `;
  }
}

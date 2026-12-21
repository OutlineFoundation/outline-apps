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

import type {MdFilledSelect} from '@material/web/all.js';

import '@material/web/all.js';
import {Localizer} from '@outline/infrastructure/i18n';
import {html, css, LitElement} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {Ref, createRef, ref} from 'lit/directives/ref.js';

import './support_form';
import {FormValues, SupportForm} from './support_form';
import {OutlineErrorReporter} from '../../shared/error_reporter';

/** Supported issue types in the feedback flow. */
enum IssueType {
  CANNOT_ADD_SERVER = 'cannot-add-server',
  CONNECTION = 'connection',
  PERFORMANCE = 'performance',
  GENERAL = 'general',
}

@customElement('contact-view')
export class ContactView extends LitElement {
  static styles = [
    css`
      :host {
        background: var(--outline-background);
        color: var(--outline-text-color);
        font-family: var(--outline-font-family);
        padding: var(--contact-view-gutter, var(--outline-gutter));
        width: 100%;
      }

      main {
        display: block;
        margin-left: auto;
        margin-right: auto;
        max-width: var(--contact-view-max-width);
      }

      md-circular-progress {
        left: 50%;
        position: absolute;
        top: 50%;
        transform: translate(-50%, -50%);
      }

      p {
        margin-top: 0.25rem;
      }

      md-filled-select {
        --md-filled-select-text-field-container-color: rgba(0, 0, 0, 0.08);
        --md-filled-select-text-field-input-text-color: var(
          --outline-text-color
        );
        --md-filled-select-text-field-label-text-color: var(
          --outline-label-color
        );
        --md-filled-select-text-field-hover-label-text-color: var(
          --outline-label-color
        );
        --md-filled-select-text-field-trailing-icon-color: var(
          --outline-text-color
        );
        --md-filled-select-text-field-hover-active-indicator-color: var(
          --outline-text-color
        );

        margin-top: 16px;
        max-width: var(--contact-view-max-width);
        padding: 4px 0;
        width: 100%;
      }

      md-filled-select::part(menu) {
        --md-menu-container-color: var(--outline-background);

        /**
         * The menu is not always rendered in the top layer (it falls back to
         * fixed positioning where the Popover API is unavailable), in which
         * case a tall menu can get stacked underneath the app header. Setting
         * a maximum height will make the dropdown small enough to not run into
         * this issue.
         */
        max-height: 200px;
      }

      md-select-option {
        /**
         * Our items here are quite long and tend to wrap to several lines, so
         * let them grow from the default one-line height.
         */
        --md-menu-item-one-line-container-height: 48px;
        --md-menu-item-top-space: var(--outline-mini-gutter);
        --md-menu-item-bottom-space: var(--outline-mini-gutter);
        --md-menu-item-label-text-color: var(--outline-text-color);
        --md-menu-item-label-text-line-height: 1.25rem;
        --md-menu-item-selected-container-color: color-mix(
          in srgb,
          var(--outline-primary) 12%,
          transparent
        );
        --md-menu-item-selected-label-text-color: var(--outline-text-color);
      }

      /* Style links for better visibility in dark mode */
      a {
        color: var(--outline-primary);
        text-decoration: none;
      }
    `,
  ];

  private static readonly ISSUES: IssueType[] = [
    IssueType.CANNOT_ADD_SERVER,
    IssueType.CONNECTION,
    IssueType.PERFORMANCE,
    IssueType.GENERAL,
  ];

  @property({type: Object}) localize: Localizer = msg => msg;
  @property({type: Object, attribute: 'error-reporter'})
  errorReporter: OutlineErrorReporter;

  @state() private selectedIssueType: IssueType = IssueType.GENERAL;
  private formValues: Partial<FormValues> = {};
  private readonly formRef: Ref<SupportForm> = createRef();
  @query('md-filled-select') private issueSelect: MdFilledSelect;
  @state() private isFormSubmitting = false;

  private selectIssue(e: Event) {
    const value = (e.target as MdFilledSelect).value as IssueType;
    if (!ContactView.ISSUES.includes(value)) {
      return;
    }
    this.selectedIssueType = value;
  }

  protected updated() {
    // The select copies the selected option's text when the selection is made.
    // Select it again so that the field follows the option's current text, for
    // example once the translations have loaded.
    this.issueSelect?.select(this.selectedIssueType);
  }

  reset() {
    this.isFormSubmitting = false;
    this.selectedIssueType = IssueType.GENERAL;
    this.formValues = {};
  }

  private async submitForm() {
    this.isFormSubmitting = true;

    if (!this.formRef.value.valid) {
      throw Error('Cannot submit invalid form.');
    }

    const {description, email, ...tags} = this.formValues as FormValues;
    try {
      await this.errorReporter.sendFeedback(
        description,
        this.selectedIssueType?.toString() ?? 'unknown',
        email,
        {
          ...tags,
          formVersion: 2,
        }
      );
    } catch (e) {
      console.error(`Failed to send feedback report: ${e.message}`);
      this.isFormSubmitting = false;
      this.dispatchEvent(new CustomEvent('error'));
      return;
    }

    this.isFormSubmitting = false;
    this.reset();
    this.dispatchEvent(new CustomEvent('success'));
  }

  render() {
    if (this.isFormSubmitting) {
      return html`
        <main>
          <md-circular-progress indeterminate></md-circular-progress>
        </main>
      `;
    }

    return html`
      <main>
        <p class="intro">${this.localize('contact-view-intro')}</p>

        <md-filled-select
          clamp-menu-width
          .label=${this.localize('contact-view-issue')}
          .value=${this.selectedIssueType}
          @change=${this.selectIssue}
        >
          ${ContactView.ISSUES.map(value => {
            return html`
              <md-select-option .value=${value}>
                <div slot="headline">
                  ${this.localize(`contact-view-issue-${value}`)}
                </div>
              </md-select-option>
            `;
          })}
        </md-filled-select>

        <support-form
          ${ref(this.formRef)}
          .localize=${this.localize}
          .disabled=${this.isFormSubmitting}
          .values=${this.formValues}
          @cancel=${this.reset}
          @submit=${this.submitForm}
        ></support-form>
      </main>
    `;
  }
}

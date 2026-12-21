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

import '@material/mwc-button';
import '@material/mwc-list/mwc-list-item';
import '@material/mwc-select';
import '@material/mwc-textarea';
import '@material/mwc-textfield';

import type {Select} from '@material/mwc-select';
import type {TextArea} from '@material/mwc-textarea';
import type {TextField} from '@material/mwc-textfield';

import {css, html, LitElement} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

export interface FeedbackDetail {
  feedbackCategory: string;
  userFeedback: string;
  userEmail: string;
  cloudProvider?: string;
}

/** The message IDs of the feedback categories, in the order they are listed. */
const FEEDBACK_CATEGORIES = [
  'feedback-general',
  'feedback-install',
  'feedback-connection',
  'feedback-connection-others',
  'feedback-management',
  'feedback-suggestion',
];
const GENERAL_CATEGORY = FEEDBACK_CATEGORIES.indexOf('feedback-general');
const INSTALLATION_CATEGORY = FEEDBACK_CATEGORIES.indexOf('feedback-install');
/** The categories for which it helps to know the cloud provider of the server. */
const CLOUD_PROVIDER_CATEGORIES = [
  'feedback-install',
  'feedback-connection',
  'feedback-connection-others',
].map(category => FEEDBACK_CATEGORIES.indexOf(category));

const CLOUD_PROVIDERS = [
  'DigitalOcean',
  'Amazon Web Services',
  'Google Cloud Platform',
];

/** Collects feedback from the user. Fires `SubmitFeedback` with a `FeedbackDetail`. */
@customElement('outline-feedback-dialog')
export class OutlineFeedbackDialog extends LitElement {
  @property({attribute: false}) localize: Localizer;

  @state() private dialogTitle = '';
  @state() private feedbackExplanation = '';
  @state() private isInstallationFailure = false;
  @state() private selectedCategory = GENERAL_CATEGORY;
  @state() private hasEnteredEmail = false;

  @query('#dialog') private dialog: HTMLDialogElement;
  @query('#feedbackCategory') private feedbackCategory: Select;
  @query('#cloudProvider') private cloudProvider: Select;
  @query('#userEmail') private userEmail: TextField;
  @query('#userFeedback') private userFeedback: TextArea;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        #feedbackWrapper {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 0;
        }
        p {
          margin: 0;
        }
        p a {
          color: var(--primary-green);
        }
        p.disclaimer {
          font-size: 12px;
        }
        mwc-select,
        mwc-textfield,
        mwc-textarea {
          --mdc-select-fill-color: transparent;
          --mdc-text-field-fill-color: transparent;
          width: 100%;
        }
        mwc-textarea {
          --mdc-text-field-fill-color: #eee;
        }
        .installationFailed #feedbackCategory {
          display: none;
        }
        .installationFailed mwc-textarea {
          --mdc-text-field-fill-color: #eceff1;
          margin-top: 1em;
        }
      `,
    ];
  }

  render() {
    const cloudProviders = [
      ...CLOUD_PROVIDERS,
      this.localize('feedback-other'),
    ];
    return html`
      <dialog
        id="dialog"
        class=${this.isInstallationFailure ? 'installationFailed' : ''}
        @cancel=${(e: Event) => e.preventDefault()}
      >
        <h2>${this.dialogTitle}</h2>
        <div id="feedbackWrapper">
          <p id="feedbackExplanation" ?hidden=${!this.isInstallationFailure}>
            ${this.feedbackExplanation}
          </p>
          <mwc-select
            id="feedbackCategory"
            fixedMenuPosition
            @selected=${this.feedbackCategoryChanged}
          >
            ${FEEDBACK_CATEGORIES.map(
              (category, index) =>
                html`<mwc-list-item value=${index}
                  >${this.localize(category)}</mwc-list-item
                >`
            )}
          </mwc-select>
          <mwc-select
            id="cloudProvider"
            fixedMenuPosition
            label=${this.localize('feedback-cloud-provider')}
            ?hidden=${!this.shouldShowCloudProvider}
          >
            ${cloudProviders.map(
              cloudProvider =>
                html`<mwc-list-item value=${cloudProvider}
                  >${cloudProvider}</mwc-list-item
                >`
            )}
          </mwc-select>
          <mwc-textfield
            id="userEmail"
            type="text"
            placeholder=${this.localize('feedback-email')}
            @input=${this.userEmailValueChanged}
          ></mwc-textfield>
          <p class="disclaimer" ?hidden=${!this.shouldShowLanguageDisclaimer}>
            ${this.localize('feedback-disclaimer')}
          </p>
          <mwc-textarea
            id="userFeedback"
            label=${this.localize('feedback-label')}
            rows="4"
            validationMessage=${this.localize('feedback-error')}
            @input=${() => this.setFeedbackMissing(false)}
          ></mwc-textarea>
          <p>
            ${unsafeHTML(
              this.localize(
                'feedback-privacy',
                'openLink',
                '<a href=https://getoutline.org/policies/data-collection>',
                'closeLink',
                '</a>'
              )
            )}
          </p>
        </div>
        <p class="buttons">
          <mwc-button @click=${() => this.dialog.close()}
            >${this.localize('cancel')}</mwc-button
          >
          <mwc-button autofocus @click=${this.submitTappedHandler}
            >${this.localize('feedback-submit')}</mwc-button
          >
        </p>
      </dialog>
    `;
  }

  /**
   * Opens the dialog with every field cleared.
   *
   * @param prepopulatedMessage Text to pre-fill the feedback with.
   * @param showInstallationFailed Whether the feedback is about a failed server installation.
   */
  async open(prepopulatedMessage?: string, showInstallationFailed?: boolean) {
    this.isInstallationFailure = Boolean(showInstallationFailed);
    if (showInstallationFailed) {
      this.dialogTitle = this.localize('feedback-title-install');
      this.feedbackExplanation = this.localize('feedback-explanation-install');
    } else {
      this.dialogTitle = this.localize('feedback-title-generic');
      this.feedbackExplanation = '';
    }
    this.hasEnteredEmail = false;
    this.dialog.showModal();

    // The selects can only lay themselves out, and so display their value, once they are visible.
    await this.updateComplete;
    this.feedbackCategory.select(
      showInstallationFailed ? INSTALLATION_CATEGORY : GENERAL_CATEGORY
    );
    this.cloudProvider.select(-1);
    this.userEmail.value = '';
    this.userFeedback.value = prepopulatedMessage || '';
    // Hide the error message of a previous attempt to submit empty feedback.
    this.setFeedbackMissing(false);
    await Promise.all([
      this.feedbackCategory.layout(),
      this.cloudProvider.layout(),
    ]);
  }

  private get shouldShowCloudProvider() {
    return CLOUD_PROVIDER_CATEGORIES.includes(this.selectedCategory);
  }

  /**
   * Whether the user will be contacted and the window's locale is not English (e.g. EN, en-US).
   */
  private get shouldShowLanguageDisclaimer() {
    return !window.navigator.language.match(/^en/i) && this.hasEnteredEmail;
  }

  private submitTappedHandler() {
    // Verify that userFeedback is entered.
    if (!this.userFeedback.value) {
      this.setFeedbackMissing(true);
      return;
    }
    const data: FeedbackDetail = {
      feedbackCategory: this.localize(
        FEEDBACK_CATEGORIES[this.selectedCategory]
      ),
      userFeedback: this.userFeedback.value,
      userEmail: this.userEmail.value,
    };
    const selectedCloudProvider = this.cloudProvider.value;
    if (this.shouldShowCloudProvider && !!selectedCloudProvider) {
      data.cloudProvider = selectedCloudProvider;
    }
    this.dispatchEvent(
      new CustomEvent('SubmitFeedback', {
        bubbles: true,
        composed: true,
        detail: data,
      })
    );
    this.dialog.close();
  }

  /** Shows or hides the error message that asks the user to enter their feedback. */
  private setFeedbackMissing(isMissing: boolean) {
    this.userFeedback.setCustomValidity(
      isMissing ? this.localize('feedback-error') : ''
    );
    this.userFeedback.reportValidity();
  }

  private userEmailValueChanged() {
    this.hasEnteredEmail = !!this.userEmail.value;
  }

  private feedbackCategoryChanged(event: CustomEvent<{index: number}>) {
    if (event.detail.index >= 0) {
      this.selectedCategory = event.detail.index;
    }
  }
}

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
import '@material/web/select/filled-select.js';
import '@material/web/select/select-option.js';
import '@material/web/textfield/filled-text-field.js';

import type {MdFilledSelect} from '@material/web/select/filled-select.js';
import type {MdFilledTextField} from '@material/web/textfield/filled-text-field.js';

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
  @query('#feedbackCategory') private feedbackCategory: MdFilledSelect;
  @query('#cloudProvider') private cloudProvider: MdFilledSelect;
  @query('#userEmail') private userEmail: MdFilledTextField;
  @query('#userFeedback') private userFeedback: MdFilledTextField;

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
        md-filled-select,
        md-filled-text-field {
          --md-filled-select-text-field-container-color: transparent;
          --md-filled-text-field-container-color: transparent;
          width: 100%;
        }
        md-filled-text-field[type='textarea'] {
          --md-filled-text-field-container-color: #eee;
        }
        .installationFailed #feedbackCategory {
          display: none;
        }
        .installationFailed md-filled-text-field[type='textarea'] {
          --md-filled-text-field-container-color: #eceff1;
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
          <md-filled-select
            id="feedbackCategory"
            menu-positioning="popover"
            @change=${this.feedbackCategoryChanged}
          >
            ${FEEDBACK_CATEGORIES.map(
              (category, index) =>
                html`<md-select-option value=${index}
                  ><div slot="headline">
                    ${this.localize(category)}
                  </div></md-select-option
                >`
            )}
          </md-filled-select>
          <md-filled-select
            id="cloudProvider"
            menu-positioning="popover"
            label=${this.localize('feedback-cloud-provider')}
            ?hidden=${!this.shouldShowCloudProvider}
          >
            ${cloudProviders.map(
              cloudProvider =>
                html`<md-select-option value=${cloudProvider}
                  ><div slot="headline">${cloudProvider}</div></md-select-option
                >`
            )}
          </md-filled-select>
          <md-filled-text-field
            id="userEmail"
            type="text"
            placeholder=${this.localize('feedback-email')}
            @input=${this.userEmailValueChanged}
          ></md-filled-text-field>
          <p class="disclaimer" ?hidden=${!this.shouldShowLanguageDisclaimer}>
            ${this.localize('feedback-disclaimer')}
          </p>
          <md-filled-text-field
            type="textarea"
            id="userFeedback"
            label=${this.localize('feedback-label')}
            rows="4"
            @input=${() => this.setFeedbackMissing(false)}
          ></md-filled-text-field>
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
          <md-text-button @click=${() => this.dialog.close()}
            >${this.localize('cancel')}</md-text-button
          >
          <md-text-button @click=${this.submitTappedHandler}
            >${this.localize('feedback-submit')}</md-text-button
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

    await this.updateComplete;
    this.selectedCategory = showInstallationFailed
      ? INSTALLATION_CATEGORY
      : GENERAL_CATEGORY;
    this.feedbackCategory.selectIndex(this.selectedCategory);
    this.cloudProvider.reset();
    this.userEmail.value = '';
    this.userFeedback.value = prepopulatedMessage || '';
    // Hide the error message of a previous attempt to submit empty feedback.
    this.setFeedbackMissing(false);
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
    this.userFeedback.error = isMissing;
    this.userFeedback.errorText = isMissing
      ? this.localize('feedback-error')
      : '';
  }

  private userEmailValueChanged() {
    this.hasEnteredEmail = !!this.userEmail.value;
  }

  private feedbackCategoryChanged() {
    const index = this.feedbackCategory.selectedIndex;
    if (index >= 0) {
      this.selectedCategory = index;
    }
  }
}

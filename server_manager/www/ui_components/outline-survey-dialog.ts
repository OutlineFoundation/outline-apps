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

import '@material/web/button/text-button.js';

import {css, html, LitElement} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

/** Invites the user to take a survey, from the bottom corner of the window. */
@customElement('outline-survey-dialog')
export class OutlineSurveyDialog extends LitElement {
  @property({attribute: false}) localize: Localizer;

  @state() private surveyTitle = '';
  @state() private surveyLink = '';

  @query('#dialog') private dialog: HTMLDialogElement;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        :host {
          position: fixed;
          bottom: 0px;
          inset-inline-end: 0px;
        }
        @keyframes slide-from-bottom {
          from {
            transform: translateY(100%);
          }
          to {
            transform: none;
          }
        }
        #dialog {
          animation: slide-from-bottom 0.5s;
          margin: 0 24px 24px 24px;
          border-radius: 2px;
          position: static;
        }
        #container {
          display: flex;
        }
        #content {
          padding: 0;
          width: 100%;
        }
        #button-container {
          display: flex;
          justify-content: space-between;
        }
        h3 {
          margin-top: 8px;
        }
        img {
          height: 32px;
          margin-inline-end: 24px;
        }
        md-text-button {
          --md-text-button-leading-space: 0;
          --md-text-button-trailing-space: 0;
        }
        hr {
          margin: 12px 0;
          border: 1px solid #eee;
        }
        p {
          font-size: 11px;
          line-height: 14px;
        }
      `,
    ];
  }

  render() {
    return html`
      <dialog id="dialog">
        <div id="container">
          <img id="outlineLogo" src="images/manager-profile-2x.png" />
          <div id="content">
            <h3>${this.surveyTitle}</h3>
            <div id="button-container">
              <md-text-button @click=${() => this.dialog.close()}>
                ${this.localize('survey-decline')}
              </md-text-button>
              <a href=${this.surveyLink} @click=${() => this.dialog.close()}>
                <md-text-button>
                  ${this.localize('survey-go-to-survey')}
                </md-text-button>
              </a>
            </div>
          </div>
        </div>
        <div id="disclaimer">
          <hr />
          <p>${this.localize('survey-disclaimer')}</p>
        </div>
      </dialog>
    `;
  }

  open(title: string, surveyLink: string) {
    this.surveyTitle = title;
    this.surveyLink = surveyLink;
    // The dialog does not block the rest of the app.
    this.dialog.show();
  }
}

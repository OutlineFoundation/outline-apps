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

import {css, html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';

@customElement('outline-step-view')
export class OutlineStepView extends LitElement {
  /** Whether to display the content of the `step-action` slot. */
  @property({type: Boolean, attribute: 'display-action'}) displayAction = false;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        :host {
          display: block;
        }
        .step-container {
          padding: 36px 24px 24px;
          vertical-align: middle;
          height: auto;
          text-align: start;
          background-color: #263238;
          display: flex;
          flex-direction: column;
        }
        .step-header {
          display: flex;
          flex-direction: row;
          justify-content: space-between;
          margin-bottom: 36px;
        }
        .step-text {
          flex: 2;
          margin-inline-end: 24px;
          font-size: 20px;
          line-height: 28px;
        }
        .step-title {
          color: var(--light-gray);
        }
        .step-description {
          color: var(--medium-gray);
          max-width: 40ch;
        }
        .step-action {
          display: flex;
          justify-content: flex-end;
          flex: 1;
        }
      `,
    ];
  }

  render() {
    return html`
      <div class="step-container">
        <div class="step-header">
          <div class="step-text">
            <div class="step-title"><slot name="step-title"></slot></div>
            <div class="step-description">
              <slot name="step-description"></slot>
            </div>
          </div>
          <div class="step-action" ?hidden=${!this.displayAction}>
            <slot name="step-action"></slot>
          </div>
        </div>
        <slot></slot>
      </div>
    `;
  }
}

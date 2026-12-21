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

import '@material/web/icon/icon.js';

import {css, html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import type {Localizer} from '../localization';

/**
 * Shows the slotted instructions next to a thumbnail of a screenshot. Fires `OpenImageRequested`
 * when the user asks to see the full size screenshot.
 */
@customElement('outline-cloud-instructions-view')
export class OutlineCloudInstructionsView extends LitElement {
  @property({type: String}) heading = '';
  @property({type: String, attribute: 'image-path'}) imagePath = '';
  @property({type: String, attribute: 'thumbnail-path'}) thumbnailPath = '';
  @property({attribute: false}) localize: Localizer;

  static get styles() {
    return [
      COMMON_STYLES,
      css`
        .container {
          border: 1px solid var(--border-color);
          padding-bottom: 12px;
        }
        .header {
          display: flex;
          justify-content: space-between;
          padding: 15px 24px;
          line-height: 30px;
        }
        .showme:hover {
          cursor: pointer;
        }
        .showme md-icon {
          --md-icon-size: 16px;
          margin-inline-start: 8px;
          vertical-align: middle;
        }
        .title {
          font-size: 16px;
        }
        .thumbnail {
          width: 480px;
          height: 288px;
          margin-bottom: 24px;
        }
        .overlay {
          position: absolute;
          background: rgb(38, 50, 56);
          opacity: 0;
          display: flex;
          justify-content: center;
          align-items: center;
          cursor: pointer;
        }
        .overlay md-icon {
          color: #fff;
        }
        .overlay:hover {
          opacity: 0.57;
        }
        .instructions {
          color: var(--light-gray);
          font-size: 16px;
          line-height: 24px;
        }
      `,
    ];
  }

  render() {
    return html`
      <div class="container">
        <div class="header">
          <div class="title">${this.heading}</div>
          <div class="showme" @click=${this.openImage}>
            ${this.localize('manual-server-show-me')}<md-icon
              >open_in_new</md-icon
            >
          </div>
        </div>
        <div class="thumbnail overlay" @click=${this.openImage}>
          <md-icon>open_in_new</md-icon>
        </div>
        <img class="thumbnail" src=${this.thumbnailPath} />
        <div class="instructions">
          <slot></slot>
        </div>
      </div>
    `;
  }

  private openImage() {
    this.dispatchEvent(
      new CustomEvent('OpenImageRequested', {
        bubbles: true,
        composed: true,
        detail: {imagePath: this.imagePath},
      })
    );
  }
}

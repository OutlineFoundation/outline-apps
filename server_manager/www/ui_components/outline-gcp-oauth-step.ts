// Copyright 2021 The Outline Authors
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import '@material/web/button/outlined-button.js';
import './outline-step-view';

import {html, LitElement} from 'lit';
import {customElement, property} from 'lit/decorators.js';

import {COMMON_STYLES} from './cloud-install-styles';
import {OAUTH_STEP_STYLES} from './outline-do-oauth-step';
import type {Localizer} from '../localization';

@customElement('outline-gcp-oauth-step')
export class GcpConnectAccountApp extends LitElement {
  @property({attribute: false}) onCancel: () => void;
  @property({attribute: false}) localize: Localizer;

  static get styles() {
    return [COMMON_STYLES, OAUTH_STEP_STYLES];
  }

  render() {
    return html` <outline-step-view id="connectAccount">
      <span slot="step-title">${this.localize('gcp-oauth-connect-title')}</span>
      <span slot="step-description"
        >${this.localize('oauth-connect-description')}</span
      >
      <div class="card">
        <div class="container">
          <img src="images/gcp-logo.svg" />
          <p>${this.localize('oauth-connect-tag')}</p>
        </div>
        <md-outlined-button class="fullwidth" @click=${this.onCancelTapped}
          >${this.localize('cancel')}</md-outlined-button
        >
      </div>
    </outline-step-view>`;
  }

  private onCancelTapped() {
    if (this.onCancel) {
      this.onCancel();
    }
  }
}

/**
 * Copyright 2025 The Outline Authors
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

import '@material/web/icon/icon.js';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/menu/menu-item.js';
import '@material/web/menu/menu.js';

import type {MdIconButton} from '@material/web/iconbutton/icon-button.js';
import type {MdMenu} from '@material/web/menu/menu.js';

import {LitElement, html, css, nothing} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {gte as versionGreaterThanOrEqualTo} from 'semver';

import {type AccessKeyDataTableRow} from '..';

/**
 * The version at which the outline server starts supporting data limits.
 * Don't show options having to do with data limits if they aren't supported.
 *
 * @type {string}
 */
export const SERVER_DATA_LIMITS_SUPPORT_VERSION = '1.6.0';

/**
 * Events that can be fired from the access-key-controls element.
 */
export enum AccessKeyControlsEvent {
  DELETE = 'AccessKeyControls.Delete',
  EDIT_DATA_LIMIT = 'AccessKeyControls.EditDataLimit',
  EDIT_NAME = 'AccessKeyControls.EditName',
  SHARE = 'AccessKeyControls.Share',
}

@customElement('access-key-controls')
export class AccessKeyControls extends LitElement {
  @property({type: Object}) localize: (messageId: string) => string;
  @property({type: Object}) key: AccessKeyDataTableRow;
  @property({type: String}) serverVersion: string =
    SERVER_DATA_LIMITS_SUPPORT_VERSION;

  @query('#menuButton') menuButton: MdIconButton;
  @query('#menu') menu: MdMenu;

  static styles = css`
    :host {
      --access-key-controls-icon-size: 1.5rem;
      --access-key-controls-button-size: 2rem;

      flex-grow: 1;
    }

    md-icon-button {
      --md-icon-button-state-layer-height: var(
        --access-key-controls-button-size
      );
      --md-icon-button-state-layer-width: var(
        --access-key-controls-button-size
      );
      --md-icon-button-icon-size: var(--access-key-controls-icon-size);
      --md-sys-color-primary: currentColor;
      --md-sys-color-on-surface: currentColor;
      --md-sys-color-on-surface-variant: currentColor;
    }

    md-menu {
      --md-menu-container-color: #fff;
      --md-menu-container-shape: 4px;
    }

    md-menu-item {
      --md-sys-color-on-surface: rgba(0, 0, 0, 0.87);
      --md-sys-color-on-surface-variant: rgba(0, 0, 0, 0.6);
      white-space: nowrap;
    }

    .wrapper {
      display: flex;
      float: right;
    }

    :host([dir='rtl']) {
      float: left;
    }

    .menu-wrapper {
      position: relative;
    }
  `;

  render() {
    return html`
      <span class="wrapper">
        <md-icon-button @click=${this.share}
          ><md-icon>share</md-icon></md-icon-button
        >
        <span class="menu-wrapper">
          <md-icon-button
            id="menuButton"
            @click=${() => {
              this.menu.anchorElement = this.menuButton;
              this.menu.show();
            }}
            ><md-icon>more_vert</md-icon></md-icon-button
          >
          <md-menu id="menu" positioning="popover">
            <md-menu-item @click=${this.editName}
              ><md-icon slot="start">create</md-icon>
              <div slot="headline">
                ${this.localize('server-access-key-rename')}
              </div></md-menu-item
            >
            <md-menu-item @click=${this.delete}
              ><md-icon slot="start">delete</md-icon>
              <div slot="headline">
                ${this.localize('remove')}
              </div></md-menu-item
            >
            ${versionGreaterThanOrEqualTo(
              this.serverVersion,
              SERVER_DATA_LIMITS_SUPPORT_VERSION
            )
              ? html`<md-menu-item @click=${this.editDataLimit}
                  ><md-icon slot="start">perm_data_setting</md-icon>
                  <div slot="headline">
                    ${this.localize('data-limit')}
                  </div></md-menu-item
                >`
              : nothing}
          </md-menu>
        </span>
      </span>
    `;
  }

  delete() {
    this.dispatchEvent(
      new CustomEvent(AccessKeyControlsEvent.DELETE, {
        bubbles: true,
        composed: true,
        detail: this.key,
      })
    );
  }

  editDataLimit() {
    this.dispatchEvent(
      new CustomEvent(AccessKeyControlsEvent.EDIT_DATA_LIMIT, {
        bubbles: true,
        composed: true,
        detail: this.key,
      })
    );
  }

  editName() {
    this.dispatchEvent(
      new CustomEvent(AccessKeyControlsEvent.EDIT_NAME, {
        bubbles: true,
        composed: true,
        detail: this.key,
      })
    );
  }

  share() {
    this.dispatchEvent(
      new CustomEvent(AccessKeyControlsEvent.SHARE, {
        bubbles: true,
        composed: true,
        detail: this.key,
      })
    );
  }
}

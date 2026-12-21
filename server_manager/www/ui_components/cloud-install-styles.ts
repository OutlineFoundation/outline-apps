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

import {css} from 'lit';

/** Styles shared by the Manager's app shell components. */
export const COMMON_STYLES = css`
  :host {
    --primary-green: #00bfa5;
    --background-color: #263238;
    --background-contrast-color: #2e3a3f;
    --light-gray: rgba(255, 255, 255, 0.87);
    --medium-gray: rgba(255, 255, 255, 0.54);
    --dark-gray: rgba(0, 0, 0, 0.87);
    --border-color: rgba(255, 255, 255, 0.12);
  }

  md-text-button,
  md-outlined-button,
  md-filled-button {
    --md-sys-color-primary: rgba(0, 0, 0, 0.87);
    --md-text-button-container-shape: 2px;
    --md-outlined-button-container-shape: 2px;
    --md-filled-button-container-shape: 2px;
    --md-text-button-container-height: 36px;
    --md-outlined-button-container-height: 36px;
    --md-filled-button-container-height: 36px;
    --md-text-button-leading-space: 8px;
    --md-text-button-trailing-space: 8px;
    --md-outlined-button-leading-space: 16px;
    --md-outlined-button-trailing-space: 16px;
    --md-filled-button-leading-space: 16px;
    --md-filled-button-trailing-space: 16px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .fullwidth {
    width: 100%;
  }

  md-icon-button {
    /* Icon buttons take the color of the text around them. */
    --md-sys-color-primary: currentColor;
    --md-sys-color-on-surface: currentColor;
    --md-sys-color-on-surface-variant: currentColor;
  }

  /* Menus are light, whatever the color of the surface they open from. */
  md-menu,
  md-filled-select,
  md-outlined-select {
    --md-menu-container-color: #fff;
    --md-menu-container-shape: 4px;
  }

  md-menu-item,
  md-select-option {
    --md-sys-color-on-surface: rgba(0, 0, 0, 0.87);
    --md-sys-color-on-surface-variant: rgba(0, 0, 0, 0.6);
    --md-sys-color-secondary-container: rgba(0, 0, 0, 0.08);
    --md-sys-color-on-secondary-container: rgba(0, 0, 0, 0.87);
  }

  md-filled-select,
  md-outlined-select {
    min-width: 0;
  }

  md-linear-progress {
    --md-sys-color-primary: var(--primary-green);
    --md-linear-progress-track-color: var(--background-contrast-color);
    width: 100%;
  }

  md-filled-text-field,
  md-filled-select,
  md-outlined-select {
    --md-sys-color-primary: var(--primary-green);
  }

  hr {
    margin: 2em 0 2em 0;
  }

  p {
    color: rgba(0, 0, 0, 0.54);
    margin-top: 12px;
    margin-bottom: 24px;
  }

  dialog {
    background: #fff;
    border: none;
    border-radius: 2px;
    box-shadow:
      0 16px 24px 2px rgba(0, 0, 0, 0.14),
      0 6px 30px 5px rgba(0, 0, 0, 0.12),
      0 8px 10px -5px rgba(0, 0, 0, 0.4);
    box-sizing: border-box;
    color: rgba(0, 0, 0, 0.87);
    max-width: 540px;
    min-width: 480px;
    padding: 0;
  }

  dialog::backdrop {
    background: rgba(0, 0, 0, 0.6);
  }

  dialog > * {
    margin-top: 20px;
    padding: 0 24px;
  }

  dialog > :first-child {
    margin-top: 24px;
  }

  dialog > :last-child {
    margin-bottom: 24px;
  }

  dialog > .buttons {
    display: flex;
    justify-content: flex-end;
    margin: 0;
    padding: 8px;
  }

  dialog .dialogBanner {
    background-color: #eceff1;
    text-align: center;
    margin-top: 0;
    padding-top: 50px;
    height: 150px;
  }

  dialog .dialogBanner img {
    height: 150px;
  }

  a {
    text-decoration: none;
    color: var(--primary-green);
  }

  [hidden] {
    display: none !important;
  }

  .card-section {
    display: flex;
    padding: 24px;
    background: var(--background-contrast-color);
    border-radius: 2px;
  }

  /* Mirror progress indicators for RTL languages */
  :host(:dir(rtl)) md-linear-progress {
    transform: scaleX(-1);
  }
`;

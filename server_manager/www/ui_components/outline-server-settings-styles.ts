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

import {css} from 'lit';

/** Styles for the text fields in the server settings, which have a dark background. */
export const SERVER_SETTINGS_INPUT_STYLES = css`
  md-filled-text-field {
    --md-filled-text-field-container-color: transparent;
    --md-sys-color-on-surface: #fff;
    --md-sys-color-on-surface-variant: var(--medium-gray);
    --md-filled-text-field-hover-active-indicator-color: #fff;
    --md-sys-color-error: #f28b82;
    /* Matches the max width of outline-validated-input  */
    max-width: 545px;
    /* Create space for error messages */
    margin-bottom: 14px;
  }

  /* A read-only field has no underline. */
  md-filled-text-field.readonly {
    --md-filled-text-field-active-indicator-color: transparent;
    --md-filled-text-field-hover-active-indicator-color: transparent;
    --md-filled-text-field-focus-active-indicator-color: transparent;
    --md-filled-text-field-focus-label-text-color: var(--medium-gray);
  }
`;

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
  mwc-textfield {
    --mdc-text-field-fill-color: transparent;
    --mdc-text-field-ink-color: #fff;
    --mdc-text-field-label-ink-color: var(--medium-gray);
    --mdc-text-field-idle-line-color: var(--medium-gray);
    --mdc-text-field-hover-line-color: #fff;
    --mdc-theme-error: #f28b82;
    /* Matches the max width of outline-validated-input  */
    max-width: 545px;
    /* Create space for error messages */
    margin-bottom: 14px;
  }

  mwc-textfield.readonly {
    --mdc-text-field-idle-line-color: transparent;
    --mdc-text-field-hover-line-color: transparent;
    --mdc-theme-primary: transparent;
  }
`;

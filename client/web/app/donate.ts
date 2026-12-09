/*
  Copyright 2026 The Outline Authors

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

/**
 * The Outline Foundation's donation page. It redirects to the current
 * fundraising campaign and forwards query parameters, so the campaign can
 * change without a client release.
 *
 * The page is always opened in a browser and no payment is taken in the app.
 */
export const DONATE_URL =
  'https://donate.outline.org/?utm_source=outline-client&utm_medium=app';

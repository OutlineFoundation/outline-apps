// Copyright 2026 The Outline Authors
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

import IntlMessageFormat from 'intl-messageformat';

/** Maps message IDs to their ICU message strings, for a single language. */
export type Messages = {[messageId: string]: string};

/**
 * Returns the message with the given ID, formatted with `params`, which is a flat list of
 * placeholder names followed by their values, e.g. `localize('key', 'keyId', '3')`.
 */
export type Localizer = (
  messageId: string,
  ...params: Array<string | number>
) => string;

/**
 * Makes a `Localizer` for the given messages.
 *
 * Messages that are missing are returned as their message ID, so that it is evident which string
 * needs to be added. Until `messages` is available, every message is the empty string.
 *
 * @param language The language code of the messages, e.g. 'en'. It determines how numbers and
 *     plurals are formatted.
 * @param messages The messages of that language, or undefined if they have not been loaded yet.
 */
export function makeLocalizer(
  language: string,
  messages?: Messages
): Localizer {
  const formatters = new Map<string, IntlMessageFormat>();
  return (messageId, ...params) => {
    if (!messageId || !messages) {
      return '';
    }
    const message = messages[messageId];
    if (!message) {
      return messageId;
    }
    let formatter = formatters.get(messageId);
    if (!formatter) {
      // In ICU message syntax an apostrophe that precedes a brace starts quoted text, which is
      // not formatted. Our messages use apostrophes only as punctuation, and many translations
      // have one right before a placeholder (e.g. "d'{openLink}"), so they are all escaped.
      formatter = new IntlMessageFormat(message.replace(/'/g, "''"), language);
      formatters.set(messageId, formatter);
    }
    const values: {[name: string]: string | number} = {};
    for (let i = 0; i + 1 < params.length; i += 2) {
      const value = params[i + 1];
      // Anything other than a string or a number makes format() return a list of parts.
      values[String(params[i])] =
        typeof value === 'number' ? value : String(value);
    }
    return formatter.format(values);
  };
}

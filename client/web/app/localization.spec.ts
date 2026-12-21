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

import {makeLocalizer} from './localization';

describe('makeLocalizer', () => {
  it('returns the message for an ID', () => {
    const localize = makeLocalizer('en', {okay: 'OK'});
    expect(localize('okay')).toEqual('OK');
  });

  it('fills in placeholders from name and value pairs', () => {
    const localize = makeLocalizer('en', {
      link: 'See {openLink}the docs{closeLink} for {name}.',
    });
    expect(
      localize(
        'link',
        'openLink',
        '<a href=https://example.com>',
        'closeLink',
        '</a>',
        'name',
        'keys'
      )
    ).toEqual('See <a href=https://example.com>the docs</a> for keys.');
  });

  it('accepts numbers as placeholder values', () => {
    const localize = makeLocalizer('en', {limit: 'Limit of {num} servers'});
    expect(localize('limit', 'num', 3)).toEqual('Limit of 3 servers');
  });

  it('fills in a placeholder that follows an apostrophe', () => {
    const localize = makeLocalizer('it', {
      wait: "In attesa dell'{openLink}aggiunta{closeLink}",
      plain: "Non c'è",
    });
    expect(localize('wait', 'openLink', '<a>', 'closeLink', '</a>')).toEqual(
      "In attesa dell'<a>aggiunta</a>"
    );
    expect(localize('plain')).toEqual("Non c'è");
  });

  it('returns the ID of a message that is missing', () => {
    const localize = makeLocalizer('en', {okay: 'OK'});
    expect(localize('not-a-message')).toEqual('not-a-message');
  });

  it('returns the empty string until the messages are loaded', () => {
    const localize = makeLocalizer('en');
    expect(localize('okay')).toEqual('');
  });

  it('leaves HTML in messages as it is', () => {
    const localize = makeLocalizer('en', {
      html: 'Read the <a href="{url}">docs</a><br>today',
    });
    expect(localize('html', 'url', 'https://example.com')).toEqual(
      'Read the <a href="https://example.com">docs</a><br>today'
    );
  });
});

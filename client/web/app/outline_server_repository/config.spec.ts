// Copyright 2024 The Outline Authors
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

import * as config from './config';
import {InvalidServiceConfiguration} from '../../model/errors';
import * as methodChannel from '../method_channel';

describe('parseAccessKey', () => {
  methodChannel.installDefaultMethodChannel({
    async invokeMethod(methodName: string, params: string): Promise<string> {
      if (!params) {
        throw Error('empty transport config');
      }
      if (params.indexOf('cause-invalid-key-error') > -1) {
        throw new InvalidServiceConfiguration('fake invalid config');
      }
      if (params.indexOf('cause-backend-failure') > -1) {
        throw new Error('fake backend failure');
      }
      return `{"client": ${JSON.stringify(
        params
      )}, "firstHop": "first-hop:4321", "connectionType": "tunneled"}`;
    },
  });

  it('extracts name from ss:// key', async () => {
    const clientConfig = `ss://${encodeURIComponent(
      btoa('chacha20-ietf-poly1305:SECRET')
    )}@example.com:4321`;
    const accessKey = `${clientConfig}#My%20Server`;
    expect(await config.parseAccessKey(accessKey)).toEqual(
      new config.StaticServiceConfig(
        'My Server',
        'first-hop:4321',
        clientConfig,
        config.ConnectionType.TUNNELED
      )
    );
  });

  it('extracts name from ssconf:// key', async () => {
    expect(
      await config.parseAccessKey('ssconf://example.com:4321/path#My%20Server')
    ).toEqual(
      new config.DynamicServiceConfig(
        'My Server',
        new URL('https://example.com:4321/path')
      )
    );
  });

  it('name extraction ignores parameters', async () => {
    const clientConfig = 'ss://anything';
    const accessKey = `${clientConfig}#foo=bar&My%20Server&baz=boo`;
    expect(await config.parseAccessKey(accessKey)).toEqual(
      new config.StaticServiceConfig(
        'My Server',
        'first-hop:4321',
        clientConfig,
        config.ConnectionType.TUNNELED
      )
    );
  });

  it('reports a rejected ss:// key as an invalid configuration', async () => {
    await expectAsync(
      config.parseAccessKey('ss://cause-invalid-key-error@example.com:4321')
    ).toBeRejectedWithError(InvalidServiceConfiguration);
  });

  it('reports a key with a malformed name fragment as invalid', async () => {
    await expectAsync(
      config.parseAccessKey('ssconf://example.com/config#100%')
    ).toBeRejectedWithError(InvalidServiceConfiguration);
  });

  it('propagates backend failures that are not about the key', async () => {
    await expectAsync(
      config.parseAccessKey('ss://cause-backend-failure@example.com:4321')
    ).toBeRejectedWithError(Error, 'fake backend failure');
  });
});

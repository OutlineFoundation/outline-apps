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

import {makeValidDropletName} from '../cloud/digitalocean_api';

describe('makeValidDropletName', () => {
  it('removes characters that are not allowed in hostnames', () => {
    expect(makeValidDropletName('Outline Server New York')).toEqual(
      'OutlineServerNewYork'
    );
  });

  it('keeps hyphens inside the name', () => {
    expect(makeValidDropletName('Outline-Server')).toEqual('Outline-Server');
  });

  it('removes hyphens left at the end of localized names', () => {
    // Russian and Armenian default server names.
    expect(makeValidDropletName('Сервер Outline, Нью-Йорк')).toEqual('Outline');
    expect(makeValidDropletName('Outline-ի սերվեր, Ամստերդամ')).toEqual(
      'Outline'
    );
  });

  it('removes hyphens left at the start of localized names', () => {
    expect(makeValidDropletName('Нью-Йорк Outline')).toEqual('Outline');
  });
});

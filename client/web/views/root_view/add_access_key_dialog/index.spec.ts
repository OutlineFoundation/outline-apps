/*
  Copyright 2024 The Outline Authors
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

import {fixture, html, nextFrame} from '@open-wc/testing';

import './index';
import {AddAccessKeyDialog} from './index';
import {localize} from '../../../testing/localize';

const VALID_ACCESS_KEY =
  'ss://YWVzLTI1Ni1nY206c2VjcmV0QHNzLm9yZw@127.0.0.1:443#Test';

async function accessKeyValidator(key: string): Promise<boolean> {
  return key.startsWith('ss://') || key.startsWith('ssconf://');
}

describe('AddAccessKeyDialog', () => {
  let el: AddAccessKeyDialog;
  let validatorSpy: jasmine.Spy;

  beforeEach(async () => {
    validatorSpy = jasmine
      .createSpy('accessKeyValidator')
      .and.callFake(accessKeyValidator);
    el = await fixture(html`
      <add-access-key-dialog
        .localize=${localize}
        .accessKeyValidator=${validatorSpy}
        .open=${true}
      ></add-access-key-dialog>
    `);
    await nextFrame();
    validatorSpy.calls.reset();
  });

  it('is defined', () => {
    expect(el).toBeInstanceOf(AddAccessKeyDialog);
  });

  describe('attributeChangedCallback guard', () => {
    // Lit 3.x lowercases property names to derive observed attribute names,
    // so `accessKey` is observed as `accesskey`.
    it('calls the validator when the accesskey attribute changes', async () => {
      el.setAttribute('accesskey', VALID_ACCESS_KEY);
      await nextFrame();
      expect(validatorSpy).toHaveBeenCalledWith(VALID_ACCESS_KEY);
    });

    it('does not call the validator when an unrelated attribute changes', async () => {
      el.setAttribute('open', '');
      await nextFrame();
      expect(validatorSpy).not.toHaveBeenCalled();
    });

    it('does not throw when the accesskey attribute changes', () => {
      expect(() => {
        el.setAttribute('accesskey', VALID_ACCESS_KEY);
      }).not.toThrow();
    });
  });

  describe('validator failures', () => {
    const errorText = () =>
      el
        .shadowRoot!.querySelector('md-filled-text-field')!
        .getAttribute('error-text');
    const confirmDisabled = () =>
      el
        .shadowRoot!.querySelector('md-filled-button')!
        .hasAttribute('disabled');

    it('reports an invalid key when the validator returns false', async () => {
      el.setAttribute('accesskey', 'not-a-key');
      await nextFrame();
      expect(errorText()).toEqual(localize('add-access-key-dialog-error-text'));
      expect(confirmDisabled()).toBeTrue();
    });

    it('reports the failure when the validator throws', async () => {
      validatorSpy.and.rejectWith(
        new Error('Internal service error', {
          cause: new Error('cannot load backend.dll'),
        })
      );
      el.setAttribute('accesskey', VALID_ACCESS_KEY);
      await nextFrame();
      expect(errorText()).toEqual(
        localize(
          'add-access-key-dialog-validation-error-text',
          'message',
          'Internal service error: cannot load backend.dll'
        )
      );
      expect(errorText()).not.toContain('Invalid access key');
      expect(confirmDisabled()).toBeTrue();
    });

    it('clears the failure once the validator succeeds again', async () => {
      validatorSpy.and.rejectWith(new Error('transient failure'));
      el.setAttribute('accesskey', VALID_ACCESS_KEY);
      await nextFrame();
      validatorSpy.and.callFake(accessKeyValidator);
      el.setAttribute('accesskey', `${VALID_ACCESS_KEY}2`);
      await nextFrame();
      expect(errorText()).toEqual(localize('add-access-key-dialog-error-text'));
      expect(confirmDisabled()).toBeFalse();
    });
  });
});

// Copyright 2018 The Outline Authors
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

import {InMemoryStorage} from '@outline/infrastructure/memory_storage';

import {App, unwrapInvite, isOutlineAccessKey} from './app';
import {EnvironmentVariables} from './environment';
import {Appearance, Settings, SettingsKey} from './settings';
import {EventQueue} from '../model/events';
import {Server, ServerRepository} from '../model/server';
import {OutlineErrorReporter} from '../shared/error_reporter';

describe('unwrapInvite', () => {
  it('ignores empty string', () => {
    expect(unwrapInvite('')).toEqual('');
  });

  it('ignores garbage', () => {
    const s = 'i am not a shadowsocks link';
    expect(unwrapInvite(s)).toEqual(s);
  });

  it('ignores url without fragment', () => {
    const s = 'https://whatever.com/invite.html';
    expect(unwrapInvite(s)).toEqual(s);
  });

  it('ignores non-ss fragment', () => {
    const s = 'https://whatever.com/invite.html#iamjustaname';
    expect(unwrapInvite(s)).toEqual(s);
  });

  it('detects ss fragment', () => {
    const s = 'ss://myhost.com:3333';
    expect(
      unwrapInvite(`https://whatever.com/invite.html#${encodeURIComponent(s)}`)
    ).toEqual(s);
  });

  it('handles fragment after redirect', () => {
    const s = 'ss://myhost.com:3333';
    expect(
      unwrapInvite(
        `https://whatever.com/invite.html#/en/invite/${encodeURIComponent(s)}`
      )
    ).toEqual(s);
  });
});

describe('isOutlineAccessKey', () => {
  it('ignores empty string', () => expect(isOutlineAccessKey('')).toBe(false));
  it('ignores garbage', () =>
    expect(isOutlineAccessKey('i am not a outline service location')).toBe(
      false
    ));
  it('ignores random https links', () =>
    expect(isOutlineAccessKey('https://example.com')).toBe(false));

  it('detects static keys', () =>
    expect(isOutlineAccessKey('ss://myhost.com:3333')).toBe(true));
  it('detects dynamic keys', () =>
    expect(
      isOutlineAccessKey('ssconf://my.cool.server.com:3423#veryfast')
    ).toBe(true));
});

describe('App appearance', () => {
  const documentClassList = document.documentElement.classList;
  let systemTheme: EventTarget & {matches: boolean};
  let settings: Settings;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rootEl: any;

  function setSystemDark(matches: boolean) {
    systemTheme.matches = matches;
    systemTheme.dispatchEvent(new Event('change'));
  }

  function expectDarkMode(isDark: boolean) {
    expect(rootEl.darkMode).toBe(isDark);
    expect(documentClassList.contains('dark')).toBe(isDark);
  }

  function startApp() {
    new App(
      new EventQueue(),
      {getAll: (): Server[] => []} as unknown as ServerRepository,
      rootEl,
      false,
      undefined,
      {getContents: async () => '', setListener: () => {}},
      {} as OutlineErrorReporter,
      settings,
      {} as EnvironmentVariables,
      {setListener: () => {}},
      {installVpn: async () => {}},
      () => {},
      document.implementation.createHTMLDocument()
    );
  }

  beforeEach(() => {
    systemTheme = Object.assign(new EventTarget(), {matches: true});
    spyOn(window, 'matchMedia')
      .withArgs('(prefers-color-scheme: dark)')
      .and.returnValue(systemTheme as unknown as MediaQueryList);
    settings = new Settings(new InMemoryStorage());
    rootEl = Object.assign(new EventTarget(), {
      localize: (key: string) => key,
      $: {serversView: new EventTarget(), addServerView: {}, privacyView: {}},
    });
  });

  afterEach(() => documentClassList.remove('dark'));

  it('follows system theme changes when no appearance was chosen', () => {
    startApp();
    expectDarkMode(true);

    setSystemDark(false);
    expectDarkMode(false);

    setSystemDark(true);
    expectDarkMode(true);
    expect(rootEl.selectedAppearance).toBe(Appearance.SYSTEM);
  });

  it('ignores system theme changes when an appearance was chosen', () => {
    settings.set(SettingsKey.APPEARANCE, Appearance.DARK);
    startApp();

    setSystemDark(false);
    expectDarkMode(true);
    expect(rootEl.selectedAppearance).toBe(Appearance.DARK);
  });

  it('follows system theme changes again after switching back to system', () => {
    settings.set(SettingsKey.APPEARANCE, Appearance.DARK);
    startApp();

    rootEl.dispatchEvent(
      new CustomEvent('SetAppearanceRequested', {
        detail: {appearance: Appearance.SYSTEM},
      })
    );
    setSystemDark(false);
    expectDarkMode(false);
  });
});

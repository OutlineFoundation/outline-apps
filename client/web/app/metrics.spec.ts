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

import {
  connectPhase,
  keyKind,
  keyKindFromAccessKey,
  metricErrorCode,
} from './metrics';
import * as errors from '../model/errors';
import {
  deserializeError,
  GoErrorCode,
  PlatformError,
} from '../model/platform_error';

describe('keyKind', () => {
  it('tells dynamic keys from static ones', () => {
    expect(keyKind({isDynamic: true})).toEqual('dynamic');
    expect(keyKind({isDynamic: false})).toEqual('static');
  });
});

describe('metricErrorCode', () => {
  it('uses the Go code of platform errors', () => {
    expect(
      metricErrorCode(
        new PlatformError(GoErrorCode.PROXY_SERVER_UNREACHABLE, 'dial failed')
      )
    ).toEqual('ERR_PROXY_SERVER_UNREACHABLE');
  });

  it('maps native errors to stable names', () => {
    expect(metricErrorCode(new errors.RemoteUdpForwardingDisabled())).toEqual(
      'UDP_RELAY_NOT_ENABLED'
    );
    expect(metricErrorCode(new errors.VpnStartFailure())).toEqual(
      'VPN_START_FAILURE'
    );
  });

  it('maps config errors to stable names', () => {
    expect(metricErrorCode(new errors.ServerIncompatible('x'))).toEqual(
      'SERVER_INCOMPATIBLE'
    );
    expect(
      metricErrorCode(new errors.ShadowsocksUnsupportedCipher('x'))
    ).toEqual('UNSUPPORTED_CIPHER');
  });

  it('unwraps the cause of a proxy connection failure', () => {
    const e = new errors.ProxyConnectionFailure('failed', {
      cause: new errors.SystemConfigurationException(),
    });
    expect(metricErrorCode(e)).toEqual('ERR_ROUTING_SERVICE_NOT_RUNNING');
  });

  // What the app really receives: native code passes the Go error as JSON and
  // `deserializeError` rebuilds it.
  function fromGo(code: string, cause?: object): Error {
    return deserializeError(
      JSON.stringify({code, message: 'dial tcp 1.2.3.4:443: timeout', cause})
    );
  }

  it('uses the Go code of an error received from native code', () => {
    for (const code of [
      'ERR_CLIENT_UNAUTHENTICATED',
      'ERR_PROXY_SERVER_UDP_NOT_SUPPORTED',
      'ERR_SYSTEM_VPN_SETUP_FAILURE',
      'ERR_RESOLVE_IP_FAILURE',
      'ERR_OPERATION_CANCELED_BY_USER',
      'ERR_INTERNAL_ERROR',
    ]) {
      expect(metricErrorCode(fromGo(code))).toEqual(code);
    }
  });

  it('gives a Go failure one name however it reaches the app', () => {
    // These six codes are rebuilt as a class of their own.
    for (const code of [
      'ERR_FETCH_CONFIG_FAILURE',
      'ERR_INVALID_CONFIG',
      'ERR_PROXY_SERVER_UNREACHABLE',
      'ERR_ROUTING_SERVICE_NOT_RUNNING',
      'ERR_VPN_PERMISSION_NOT_GRANTED',
      'ERR_PROVIDER',
    ]) {
      expect(fromGo(code).name).not.toEqual(code);
      expect(metricErrorCode(fromGo(code))).toEqual(code);
      expect(
        metricErrorCode(new PlatformError(code as GoErrorCode, 'x'))
      ).toEqual(code);
    }
  });

  it('uses the Go code of an error wrapped in a connection failure', () => {
    const e = new errors.ProxyConnectionFailure('failed', {
      cause: fromGo('ERR_CLIENT_UNAUTHENTICATED'),
    });
    expect(metricErrorCode(e)).toEqual('ERR_CLIENT_UNAUTHENTICATED');
  });

  it('reports a connection failure without a cause as such', () => {
    expect(metricErrorCode(new errors.ProxyConnectionFailure('x'))).toEqual(
      'PROXY_CONNECTION_FAILURE'
    );
  });

  it('never passes through a code it does not know', () => {
    expect(metricErrorCode(fromGo('ERR_uid-93842-alice'))).toEqual('UNKNOWN');
    expect(
      metricErrorCode(new PlatformError('uid-93842-alice' as GoErrorCode, 'x'))
    ).toEqual('UNKNOWN');
    const named = new Error('x');
    named.name = 'uid-93842-alice';
    expect(metricErrorCode(named)).toEqual('UNKNOWN');
  });

  it('maps an invalid dynamic key location', () => {
    expect(metricErrorCode(new errors.ServerUrlInvalid('x'))).toEqual(
      'SERVER_URL_INVALID'
    );
  });

  it('never leaks the message', () => {
    const code = metricErrorCode(new Error('dial tcp 1.2.3.4:443: timeout'));
    expect(code).toEqual('UNKNOWN');
    expect(code).not.toContain('1.2.3.4');
  });
});

describe('connectPhase', () => {
  it('classifies dynamic key fetch failures', () => {
    expect(connectPhase(new errors.SessionConfigFetchFailed('x'))).toEqual(
      'fetch-config'
    );
    expect(
      connectPhase(new PlatformError(GoErrorCode.FETCH_CONFIG_FAILED, 'x'))
    ).toEqual('fetch-config');
  });

  it('classifies config errors', () => {
    expect(connectPhase(new errors.InvalidServiceConfiguration('x'))).toEqual(
      'parse'
    );
    expect(
      connectPhase(new PlatformError(GoErrorCode.INVALID_CONFIG, 'x'))
    ).toEqual('parse');
  });

  it('classifies errors received from native code', () => {
    const fromGo = (code: string) =>
      deserializeError(JSON.stringify({code, message: 'x'}));
    expect(connectPhase(fromGo('ERR_FETCH_CONFIG_FAILURE'))).toEqual(
      'fetch-config'
    );
    expect(connectPhase(fromGo('ERR_PROVIDER'))).toEqual('fetch-config');
    expect(connectPhase(fromGo('ERR_INVALID_CONFIG'))).toEqual('parse');
    expect(connectPhase(fromGo('ERR_CLIENT_UNAUTHENTICATED'))).toEqual(
      'vpn-start'
    );
  });

  it('looks inside a connection failure, as the error code does', () => {
    const e = new errors.ProxyConnectionFailure('failed', {
      cause: new errors.InvalidServiceConfiguration('x'),
    });
    expect(connectPhase(e)).toEqual('parse');
    expect(metricErrorCode(e)).toEqual('ERR_INVALID_CONFIG');
  });

  it('defaults to the VPN start', () => {
    expect(connectPhase(new errors.ServerUnreachable())).toEqual('vpn-start');
    expect(
      connectPhase(
        new PlatformError(GoErrorCode.ROUTING_SERVICE_NOT_RUNNING, 'x')
      )
    ).toEqual('vpn-start');
  });
});

describe('keyKindFromAccessKey', () => {
  it('classifies keys by scheme', () => {
    expect(keyKindFromAccessKey('ss://abc@host:1#name')).toEqual('static');
    expect(keyKindFromAccessKey(' SSCONF://example.com/key')).toEqual(
      'dynamic'
    );
    expect(keyKindFromAccessKey('HTTPS://example.com/key')).toEqual('dynamic');
    expect(keyKindFromAccessKey('ssconf://example.com/key')).toEqual('dynamic');
    expect(keyKindFromAccessKey(' https://example.com/key ')).toEqual(
      'dynamic'
    );
  });
});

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

/**
 * Helpers that turn app state and errors into the low-cardinality attribute
 * values the metrics schema allows. Nothing here may return a hostname, an
 * address, a key, a server name or a free-form message.
 */

import * as errors from '../model/errors';
import {GoErrorCode, PlatformError} from '../model/platform_error';
import {Server, TransportSummary} from '../model/server';

/** Which step of connecting failed. */
export type ConnectPhase = 'fetch-config' | 'parse' | 'vpn-start';

export type KeyKind = 'static' | 'dynamic';

export function keyKind(server: Pick<Server, 'isDynamic'>): KeyKind {
  return server.isDynamic ? 'dynamic' : 'static';
}

/**
 * Returns the kind of an access key from its scheme, without parsing the rest
 * of it. The scheme is compared the way `parseAccessKey` does, ignoring case.
 */
export function keyKindFromAccessKey(accessKey: string): KeyKind {
  const scheme = accessKey.trim().toLowerCase();
  return scheme.startsWith('ssconf://') || scheme.startsWith('https://')
    ? 'dynamic'
    : 'static';
}

const GO_ERROR_CODES: ReadonlySet<string> = new Set(Object.values(GoErrorCode));

const UNKNOWN_ERROR = 'UNKNOWN';

/**
 * Returns the `ERR_*` code of an error that comes from Go, or undefined if the
 * error does not carry one.
 *
 * When an error crosses from native code into the app it is rebuilt by
 * `deserializeError`, which keeps the Go code in the `name` of a plain `Error`
 * for every code that has no class of its own. The code is text from the
 * native side, so it is only returned when it is one of the known codes.
 */
function goErrorCode(e: unknown): string | undefined {
  let code: string | undefined;
  if (e instanceof PlatformError) {
    code = String(e.code);
  } else if (e instanceof Error) {
    code = e.name;
  }
  return code !== undefined && GO_ERROR_CODES.has(code) ? code : undefined;
}

// A generic connection failure wraps the more specific error as its cause.
function unwrapConnectionFailure(e: unknown): unknown {
  return e instanceof errors.ProxyConnectionFailure && e.cause ? e.cause : e;
}

/**
 * Returns a stable code for an error, from a fixed set of values. Errors from
 * Go carry their own `ERR_*` code. The few that `deserializeError` turns into
 * a class of their own are mapped back to that code, so that a failure has one
 * name however it reaches the app. Errors that only exist in TypeScript are
 * mapped explicitly, because class names do not survive minification.
 * Anything else is `UNKNOWN`: no name or message is ever passed through.
 */
export function metricErrorCode(error: unknown): string {
  const e = unwrapConnectionFailure(error);
  const goCode = goErrorCode(e);
  if (goCode) {
    return goCode;
  }
  if (e instanceof PlatformError) {
    return UNKNOWN_ERROR;
  }
  if (e instanceof errors.VpnPermissionNotGranted) {
    return GoErrorCode.VPN_PERMISSION_NOT_GRANTED;
  }
  if (e instanceof errors.InvalidServerCredentials) {
    return 'INVALID_SERVER_CREDENTIALS';
  }
  if (e instanceof errors.RemoteUdpForwardingDisabled) {
    return 'UDP_RELAY_NOT_ENABLED';
  }
  if (e instanceof errors.ServerUnreachable) {
    return GoErrorCode.PROXY_SERVER_UNREACHABLE;
  }
  if (e instanceof errors.IllegalServerConfiguration) {
    return 'ILLEGAL_SERVER_CONFIGURATION';
  }
  if (e instanceof errors.NoAdminPermissions) {
    return 'NO_ADMIN_PERMISSIONS';
  }
  if (e instanceof errors.SystemConfigurationException) {
    return GoErrorCode.ROUTING_SERVICE_NOT_RUNNING;
  }
  if (e instanceof errors.ClientStartFailure) {
    return 'CLIENT_START_FAILURE';
  }
  if (e instanceof errors.ConfigureSystemProxyFailure) {
    return 'CONFIGURE_SYSTEM_PROXY_FAILURE';
  }
  if (e instanceof errors.UnsupportedRoutingTable) {
    return 'UNSUPPORTED_ROUTING_TABLE';
  }
  if (e instanceof errors.VpnStartFailure) {
    return 'VPN_START_FAILURE';
  }
  if (e instanceof errors.UnexpectedPluginError) {
    return 'UNEXPECTED';
  }
  if (e instanceof errors.SessionConfigFetchFailed) {
    return GoErrorCode.FETCH_CONFIG_FAILED;
  }
  if (e instanceof errors.SessionProviderError) {
    return GoErrorCode.PROVIDER_ERROR;
  }
  if (e instanceof errors.InvalidServiceConfiguration) {
    return GoErrorCode.INVALID_CONFIG;
  }
  if (e instanceof errors.ServerIncompatible) {
    return 'SERVER_INCOMPATIBLE';
  }
  if (e instanceof errors.ShadowsocksUnsupportedCipher) {
    return 'UNSUPPORTED_CIPHER';
  }
  if (e instanceof errors.ServerUrlInvalid) {
    return 'SERVER_URL_INVALID';
  }
  if (e instanceof errors.ProxyConnectionFailure) {
    return 'PROXY_CONNECTION_FAILURE';
  }
  if (e instanceof errors.NativeError) {
    return 'NATIVE_ERROR';
  }
  return UNKNOWN_ERROR;
}

/** Returns the step of connecting at which the error occurred. */
export function connectPhase(error: unknown): ConnectPhase {
  const e = unwrapConnectionFailure(error);
  const goCode = goErrorCode(e);
  if (
    e instanceof errors.SessionConfigFetchFailed ||
    e instanceof errors.SessionProviderError ||
    goCode === GoErrorCode.FETCH_CONFIG_FAILED ||
    goCode === GoErrorCode.PROVIDER_ERROR
  ) {
    return 'fetch-config';
  }
  if (
    e instanceof errors.InvalidServiceConfiguration ||
    e instanceof errors.ServerIncompatible ||
    e instanceof errors.ShadowsocksUnsupportedCipher ||
    e instanceof errors.IllegalServerConfiguration ||
    e instanceof errors.ServerUrlInvalid ||
    goCode === GoErrorCode.INVALID_CONFIG
  ) {
    return 'parse';
  }
  return 'vpn-start';
}

// A config node that only pairs a TCP transport with a UDP one. It says nothing
// about how traffic actually reaches the proxy, so it is left out of the kind.
const PAIR_TYPE = 'tcpudp';

// A config node that lists options. The client uses the first one it supports.
const FIRST_SUPPORTED_TYPE = 'first-supported';

// The transport `$type` names the client understands. Keep in sync with
// client/go/outline/configregistry/registry.go. A name that is not listed here
// is reported as `other`, never verbatim: the config comes from the access key
// provider, so an arbitrary name could carry an identifier.
const TRANSPORT_TYPES: ReadonlySet<string> = new Set([
  'basic-access',
  'block',
  'dial',
  'direct',
  'iptable',
  'shadowsocks',
  'websocket',
]);

const OTHER_TRANSPORT = 'other';

const UNKNOWN_TRANSPORT: TransportSummary = {kind: 'unknown', fallback: false};

/**
 * Summarises the transports a client config uses.
 *
 * `kind` is the sorted, deduplicated set of transport `$type` values, joined by
 * `+`. For example `shadowsocks` or `shadowsocks+websocket`. Legacy `ss://`
 * keys and legacy Shadowsocks JSON, which Go wraps without a `$type`, are
 * reported as `shadowsocks`.
 *
 * In a `first-supported` list only the option the client uses is reported: the
 * first one whose type names are all known. `fallback` is true when an earlier
 * option had to be skipped. This mirrors what Go does when it parses the
 * config, using the list of names above, so it is an approximation whenever
 * that list and the Go registry disagree.
 *
 * Only the `transport` section is read, and `kind` is built from a fixed list
 * of names, so it can never contain text chosen by the key provider.
 * Endpoints, secrets and any other values are never read.
 */
export function transportSummaryFromClientConfig(
  clientConfig: string | undefined
): TransportSummary {
  if (!clientConfig) {
    return UNKNOWN_TRANSPORT;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(clientConfig);
  } catch {
    return UNKNOWN_TRANSPORT;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return UNKNOWN_TRANSPORT;
  }
  const transport = (parsed as {transport?: unknown}).transport;
  const walk = new TransportWalk();
  if (
    transport &&
    typeof transport === 'object' &&
    !Array.isArray(transport) &&
    !('$type' in transport)
  ) {
    // Go reads a transport without a `$type` as Shadowsocks.
    walk.types.add('shadowsocks');
  }
  walk.visit(transport);
  if (walk.types.size === 0) {
    return UNKNOWN_TRANSPORT;
  }
  return {kind: [...walk.types].sort().join('+'), fallback: walk.fallback};
}

// Collects what one walk over a config node finds.
class TransportWalk {
  readonly types = new Set<string>();
  // Whether a `first-supported` list skipped an option.
  fallback = false;
  // Whether every type name met so far is one the client understands.
  supported = true;

  visit(node: unknown) {
    if (typeof node === 'string') {
      if (node.startsWith('ss://')) {
        // Legacy ss:// key, wrapped by Go as {"transport": "ss://..."}.
        this.types.add('shadowsocks');
      }
      return;
    }
    if (!node || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        this.visit(child);
      }
      return;
    }
    const record = node as {[key: string]: unknown};
    const type = record['$type'];
    if (type === FIRST_SUPPORTED_TYPE) {
      this.visitFirstSupported(record['options']);
      return;
    }
    if (typeof type === 'string' && type !== PAIR_TYPE) {
      if (!TRANSPORT_TYPES.has(type)) {
        this.types.add(OTHER_TRANSPORT);
        this.supported = false;
        return;
      }
      this.types.add(type);
    } else if (type === undefined && isLegacyShadowsocksConfig(record)) {
      this.types.add('shadowsocks');
      return;
    }
    for (const [key, child] of Object.entries(record)) {
      // Go ignores keys that start with `$`, so they describe no transport.
      if (!key.startsWith('$')) {
        this.visit(child);
      }
    }
  }

  private visitFirstSupported(options: unknown) {
    if (!Array.isArray(options)) {
      return;
    }
    let skipped = false;
    for (const option of options) {
      const walk = new TransportWalk();
      walk.visit(option);
      if (!walk.supported) {
        skipped = true;
        continue;
      }
      for (const type of walk.types) {
        this.types.add(type);
      }
      this.fallback = this.fallback || skipped || walk.fallback;
      return;
    }
    // No option is supported, so the connection cannot be made.
    this.types.add(OTHER_TRANSPORT);
    this.supported = false;
  }
}

function isLegacyShadowsocksConfig(record: {[key: string]: unknown}): boolean {
  return 'server' in record && ('method' in record || 'password' in record);
}

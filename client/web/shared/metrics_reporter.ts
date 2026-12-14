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
 * Anonymous usage and connection metrics.
 *
 * Nothing is emitted until the user has answered the data sharing dialog, and
 * nothing is emitted while data sharing is switched off. Attribute values are
 * restricted to a fixed allow-list so that no identifier, address or free-form
 * message can be attached by accident.
 */

import type {Metric} from '@sentry/core';

/**
 * Holds the user's data sharing choice so that the Sentry hooks, the transport
 * and the reporter observe the same value, even though they are created at
 * different times. Sharing is off until the choice is known.
 */
export class MetricsConsentStore {
  private enabled = false;
  private readonly listeners: Array<(enabled: boolean) => void> = [];

  get(): boolean {
    return this.enabled;
  }

  set(enabled: boolean) {
    this.enabled = enabled;
    for (const listener of this.listeners) {
      listener(enabled);
    }
  }

  /** Calls `listener` on every change, and immediately with the current value. */
  subscribe(listener: (enabled: boolean) => void) {
    this.listeners.push(listener);
    listener(this.enabled);
  }
}

/** Metric names. The `client.` prefix keeps them apart from server-side metrics. */
export enum MetricName {
  APP_START = 'client.app.start',
  APP_ACTIVE = 'client.app.active',
  SERVER_ADDED = 'client.server.added',
  CONNECT_ATTEMPT = 'client.connect.attempt',
  CONNECT_RESULT = 'client.connect.result',
  CONNECT_DURATION = 'client.connect.duration',
  DYNAMIC_KEY_FETCH = 'client.dynamic_key.fetch',
}

const METRIC_NAMES: ReadonlySet<string> = new Set(Object.values(MetricName));

/** Whether `name` is one of the app's own metrics. Anything else is never sent. */
export function isKnownMetric(name: string): boolean {
  return METRIC_NAMES.has(name);
}

/**
 * The only attribute keys a metric may carry. Anything else is dropped before
 * the metric leaves the device.
 */
export const ALLOWED_ATTRIBUTES: ReadonlySet<string> = new Set([
  // Added by the Sentry SDK. Release and environment drive Sentry's own
  // filters; the SDK name and version are informational. `user.*` and
  // `sentry.replay_id`, which the SDK may also add, are deliberately absent.
  'sentry.release',
  'sentry.environment',
  'sentry.sdk.name',
  'sentry.sdk.version',
  // Set by the app.
  'platform',
  'os.major',
  'app.version',
  'key.kind',
  'transport',
  'transport.fallback',
  'first.report',
  'days.since.last',
  'result',
  'error.code',
  'phase',
]);

export type MetricAttributeValue = string | number | boolean;
export type MetricAttributes = {[key: string]: MetricAttributeValue};

export type MetricUnit = 'millisecond';

/** The subset of `Sentry.metrics` we use. Both the browser and Electron SDKs provide it. */
export interface MetricsApi {
  count(
    name: string,
    value?: number,
    options?: {attributes?: MetricAttributes}
  ): void;
  distribution(
    name: string,
    value: number,
    options?: {unit?: string; attributes?: MetricAttributes}
  ): void;
}

export interface MetricsReporter {
  /** Increments a counter. `value` defaults to 1. */
  count(name: MetricName, attributes?: MetricAttributes, value?: number): void;
  /** Records one sample of a distribution. */
  distribution(
    name: MetricName,
    value: number,
    unit: MetricUnit,
    attributes?: MetricAttributes
  ): void;
  /** Switches data sharing on or off. Takes effect immediately. */
  setConsent(enabled: boolean): void;
}

/** Used until consent is known, and on platforms without a metrics backend. */
export class NoopMetricsReporter implements MetricsReporter {
  count() {}
  distribution() {}
  setConsent() {}
}

/**
 * Drops attributes that are not on the allow-list and coerces the rest to the
 * primitive types Sentry accepts.
 */
export function scrubAttributes(
  attributes: {[key: string]: unknown} | undefined
): MetricAttributes {
  const scrubbed: MetricAttributes = {};
  if (!attributes) {
    return scrubbed;
  }
  for (const [key, value] of Object.entries(attributes)) {
    if (!ALLOWED_ATTRIBUTES.has(key)) {
      continue;
    }
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      scrubbed[key] = value;
    }
  }
  return scrubbed;
}

/**
 * Builds the `beforeSendMetric` hook for `Sentry.init`. It enforces consent and
 * the attribute allow-list on every metric, including any that bypass the
 * reporter, before the metric is buffered. The SDK can still add attributes
 * afterwards, so `filterMetricEnvelope` applies the allow-list again when the
 * metric is sent.
 */
export function makeBeforeSendMetric(
  consentStore: MetricsConsentStore
): (metric: Metric) => Metric | null {
  return (metric: Metric) => {
    if (!consentStore.get() || !isKnownMetric(metric.name)) {
      return null;
    }
    return {...metric, attributes: scrubAttributes(metric.attributes)};
  };
}

// Sentry envelope item type that carries metrics.
const METRIC_ITEM_TYPE = 'trace_metric';

// The shape of a Sentry envelope, declared structurally so that the same code
// works with the browser SDK and with the Electron SDK's own copy of the core.
export type EnvelopeItemLike = [
  itemHeaders: {type: string; [key: string]: unknown},
  payload: unknown,
];
export type EnvelopeLike = [headers: object, items: EnvelopeItemLike[]];

export interface TransportLike<E, R> {
  send(envelope: E): PromiseLike<R>;
  flush(timeout?: number): PromiseLike<boolean>;
}

/**
 * Returns a random trace ID in the format Sentry expects: 32 lowercase
 * hexadecimal characters.
 */
function randomTraceId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Whether an envelope holds metrics and nothing else. Use it as the
 * `shouldStore` option of an offline transport, so that only metrics are kept
 * on the device when they cannot be sent. Crash reports and feedback, which
 * can hold an email address and free text, are then never written to storage.
 */
export function isMetricEnvelope(envelope: EnvelopeLike): boolean {
  const items = envelope[1];
  return (
    items.length > 0 &&
    items.every(([itemHeaders]) => itemHeaders.type === METRIC_ITEM_TYPE)
  );
}

/**
 * Drops the attributes of a serialized metric that are not on the allow-list.
 * In an envelope the attributes are a map from key to `{value, type}`.
 */
function scrubSerializedAttributes(attributes: unknown): {
  [key: string]: unknown;
} {
  const scrubbed: {[key: string]: unknown} = {};
  if (!attributes || typeof attributes !== 'object') {
    return scrubbed;
  }
  for (const [key, value] of Object.entries(attributes)) {
    if (ALLOWED_ATTRIBUTES.has(key)) {
      scrubbed[key] = value;
    }
  }
  return scrubbed;
}

/**
 * Prepares the metrics in an envelope for sending. Returns null if nothing is
 * left to send. Non-metric items (feedback, crash reports) pass through
 * untouched.
 *
 * - When data sharing is off, every metric is removed.
 * - Any metric that is not one of the app's own is removed.
 * - Attributes that are not on the allow-list are removed. The SDK adds some
 *   after `beforeSendMetric` has run, and the Electron main process adds the
 *   full OS version to metrics coming from the renderer, so the hook alone
 *   cannot guarantee the allow-list.
 * - Every remaining metric gets a fresh random trace ID and loses its span ID.
 *   The SDK stamps each metric with the trace ID of the app session, the same
 *   one it puts on crash reports and on feedback, which may carry the user's
 *   email address. Replacing it keeps metrics from being joined to those
 *   reports, or to each other.
 *
 * This runs at send time, so it also covers metrics that were captured while
 * sharing was on and queued by an offline transport.
 */
export function filterMetricEnvelope(
  envelope: EnvelopeLike,
  enabled: boolean
): EnvelopeLike | null {
  const [headers, items] = envelope;
  const kept: EnvelopeItemLike[] = [];
  let changed = false;
  for (const item of items) {
    const [itemHeaders, payload] = item;
    if (itemHeaders.type !== METRIC_ITEM_TYPE) {
      kept.push(item);
      continue;
    }
    changed = true;
    const container = payload as {
      items?: Array<{name?: unknown; [key: string]: unknown}>;
    };
    if (!enabled || !container || !Array.isArray(container.items)) {
      // A payload in a shape we cannot inspect is dropped as well, because its
      // trace IDs cannot be replaced.
      continue;
    }
    const allowed = container.items
      .filter(metric => isKnownMetric(String(metric.name)))
      .map(metric => {
        const {span_id: _spanId, ...rest} = metric;
        return {
          ...rest,
          trace_id: randomTraceId(),
          attributes: scrubSerializedAttributes(rest.attributes),
        };
      });
    if (allowed.length === 0) {
      continue;
    }
    kept.push([
      {...itemHeaders, item_count: allowed.length},
      {...container, items: allowed},
    ]);
  }
  if (kept.length === 0) {
    return null;
  }
  return changed ? [headers, kept] : envelope;
}

/**
 * Wraps a transport factory so that metrics are filtered by consent and
 * unlinked from the app session at send time (see `filterMetricEnvelope`). Use it as the inner transport of an offline transport, so that queued
 * metrics are re-checked when they are finally flushed.
 */
export function makeConsentGatedTransport<O, E extends EnvelopeLike, R>(
  consentStore: MetricsConsentStore,
  makeTransport: (options: O) => TransportLike<E, R>
): (options: O) => TransportLike<E, R> {
  return options => {
    const inner = makeTransport(options);
    return {
      send: envelope => {
        const filtered = filterMetricEnvelope(envelope, consentStore.get());
        if (!filtered) {
          // Report success so the envelope is not retried or re-queued.
          return Promise.resolve({} as R);
        }
        return inner.send(filtered as E);
      },
      flush: timeout => inner.flush(timeout),
    };
  };
}

/**
 * The `Sentry.init` options shared by every platform that reports metrics.
 * Spread them into the platform's own options.
 */
export function metricsSentryOptions(consentStore: MetricsConsentStore) {
  return {
    sendDefaultPii: false,
    enableMetrics: true,
    beforeSendMetric: makeBeforeSendMetric(consentStore),
  };
}

export class SentryMetricsReporter implements MetricsReporter {
  /**
   * @param api The platform's `Sentry.metrics` namespace.
   * @param defaultAttributes Attributes attached to every metric, such as the platform and app version.
   * @param consentStore Shared with the `beforeSendMetric` hook.
   */
  constructor(
    private readonly api: MetricsApi,
    private readonly defaultAttributes: MetricAttributes,
    private readonly consentStore: MetricsConsentStore
  ) {}

  count(name: MetricName, attributes?: MetricAttributes, value = 1) {
    if (!this.isAllowed(name)) {
      return;
    }
    try {
      this.api.count(name, value, {attributes: this.attributesFor(attributes)});
    } catch (e) {
      console.warn('failed to record metric', name, e);
    }
  }

  distribution(
    name: MetricName,
    value: number,
    unit: MetricUnit,
    attributes?: MetricAttributes
  ) {
    if (!this.isAllowed(name)) {
      return;
    }
    try {
      this.api.distribution(name, value, {
        unit,
        attributes: this.attributesFor(attributes),
      });
    } catch (e) {
      console.warn('failed to record metric', name, e);
    }
  }

  setConsent(enabled: boolean) {
    this.consentStore.set(enabled);
  }

  private isAllowed(name: MetricName): boolean {
    return this.consentStore.get() && isKnownMetric(name);
  }

  private attributesFor(attributes?: MetricAttributes): MetricAttributes {
    return scrubAttributes({...this.defaultAttributes, ...attributes});
  }
}

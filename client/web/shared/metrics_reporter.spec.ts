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

import * as Sentry from '@sentry/browser';

import {
  EnvelopeLike,
  filterMetricEnvelope,
  isMetricEnvelope,
  isKnownMetric,
  makeBeforeSendMetric,
  makeConsentGatedTransport,
  MetricAttributes,
  MetricName,
  MetricsApi,
  MetricsConsentStore,
  scrubAttributes,
  SentryMetricsReporter,
  TransportLike,
} from './metrics_reporter';

class FakeMetricsApi implements MetricsApi {
  counts: Array<{name: string; value: number; attributes?: MetricAttributes}> =
    [];
  distributions: Array<{
    name: string;
    value: number;
    unit?: string;
    attributes?: MetricAttributes;
  }> = [];

  count(name: string, value = 1, options?: {attributes?: MetricAttributes}) {
    this.counts.push({name, value, attributes: options?.attributes});
  }

  distribution(
    name: string,
    value: number,
    options?: {unit?: string; attributes?: MetricAttributes}
  ) {
    this.distributions.push({
      name,
      value,
      unit: options?.unit,
      attributes: options?.attributes,
    });
  }
}

describe('isKnownMetric', () => {
  it('accepts the app metrics and nothing else', () => {
    expect(isKnownMetric(MetricName.APP_START)).toBeTrue();
    expect(isKnownMetric('something.else')).toBeFalse();
  });
});

describe('MetricsConsentStore', () => {
  it('is off until set', () => {
    expect(new MetricsConsentStore().get()).toBeFalse();
  });

  it('notifies subscribers immediately and on change', () => {
    const store = new MetricsConsentStore();
    const seen: boolean[] = [];
    store.subscribe(enabled => seen.push(enabled));
    store.set(true);
    store.set(false);
    expect(seen).toEqual([false, true, false]);
  });
});

// What the SDK stamps on every metric, crash report and feedback of a session.
const SESSION_TRACE_ID = '0123456789abcdef0123456789abcdef';

type SentMetric = {name: string; trace_id: string; span_id?: string};

// The metrics of the first item of an envelope.
function metricsOf(envelope: EnvelopeLike): SentMetric[] {
  return (envelope[1][0][1] as {items: SentMetric[]}).items;
}

function metricEnvelope(...names: string[]): EnvelopeLike {
  return [
    {sent_at: '2026-10-20T00:00:00.000Z'},
    [
      [
        {
          type: 'trace_metric',
          item_count: names.length,
          content_type: 'application/vnd.sentry.items.trace-metric+json',
        },
        {
          version: 2,
          items: names.map(name => ({
            name,
            type: 'counter',
            value: 1,
            trace_id: SESSION_TRACE_ID,
            span_id: 'abcdef0123456789',
          })),
        },
      ],
    ],
  ];
}

function feedbackEnvelope(): EnvelopeLike {
  return [
    {sent_at: '2026-10-20T00:00:00.000Z'},
    [[{type: 'feedback'}, {message: 'hi'}]],
  ];
}

describe('filterMetricEnvelope', () => {
  it('drops a metric envelope entirely without consent', () => {
    expect(
      filterMetricEnvelope(metricEnvelope(MetricName.APP_START), false)
    ).toBeNull();
  });

  it('keeps the allowed metrics and the rest of the payload', () => {
    const envelope = metricEnvelope(MetricName.APP_START);
    const filtered = filterMetricEnvelope(envelope, true);
    expect(filtered[0]).toBe(envelope[0]);
    expect(filtered[1][0][0]).toEqual(envelope[1][0][0]);
    expect((filtered[1][0][1] as {version: number}).version).toBe(2);
    expect(metricsOf(filtered).map(m => m.name)).toEqual([
      MetricName.APP_START,
    ]);
  });

  it('replaces the session trace ID with a different one per metric', () => {
    const filtered = filterMetricEnvelope(
      metricEnvelope(MetricName.APP_START, MetricName.CONNECT_RESULT),
      true
    );
    const [first, second] = metricsOf(filtered);
    for (const metric of [first, second]) {
      expect(metric.trace_id).toMatch(/^[0-9a-f]{32}$/);
      expect(metric.trace_id).not.toBe(SESSION_TRACE_ID);
      expect('span_id' in metric).toBeFalse();
    }
    expect(first.trace_id).not.toBe(second.trace_id);
  });

  it('removes attributes that are not on the allow-list', () => {
    const envelope = metricEnvelope(MetricName.CONNECT_RESULT);
    // As serialized by the SDK. The last three are added after the
    // `beforeSendMetric` hook, the OS version by the Electron main process.
    (metricsOf(envelope)[0] as {attributes?: object}).attributes = {
      platform: {value: 'windows', type: 'string'},
      'os.major': {value: '11', type: 'string'},
      result: {value: 'success', type: 'string'},
      'os.version': {value: '10.0.22631', type: 'string'},
      'electron.process': {value: 'renderer', type: 'string'},
      'sentry.timestamp.sequence': {value: 0, type: 'integer'},
    };
    const [metric] = metricsOf(filterMetricEnvelope(envelope, true)) as Array<{
      attributes?: object;
    }>;
    expect(metric.attributes).toEqual({
      platform: {value: 'windows', type: 'string'},
      'os.major': {value: '11', type: 'string'},
      result: {value: 'success', type: 'string'},
    });
  });

  it('sends a metric without attributes with an empty attribute map', () => {
    const [metric] = metricsOf(
      filterMetricEnvelope(metricEnvelope(MetricName.APP_START), true)
    ) as Array<{attributes?: object}>;
    expect(metric.attributes).toEqual({});
  });

  it('does not modify the envelope it is given', () => {
    const envelope = metricEnvelope(MetricName.APP_START);
    filterMetricEnvelope(envelope, true);
    expect(metricsOf(envelope)[0].trace_id).toBe(SESSION_TRACE_ID);
  });

  it('drops a metric payload it cannot inspect', () => {
    const envelope: EnvelopeLike = [{}, [[{type: 'trace_metric'}, 'opaque']]];
    expect(filterMetricEnvelope(envelope, true)).toBeNull();
  });

  it('removes only the metrics with unknown names, keeping the rest of the payload', () => {
    const envelope = metricEnvelope(MetricName.APP_START, 'something.else');
    const filtered = filterMetricEnvelope(envelope, true);
    const [, items] = filtered;
    expect(items.length).toBe(1);
    const [headers, payload] = items[0] as unknown as [
      {item_count: number},
      {version: number; items: Array<{name: string}>},
    ];
    expect(headers.item_count).toBe(1);
    expect(payload.version).toBe(2);
    expect(payload.items.map(m => m.name)).toEqual([MetricName.APP_START]);
  });

  it('drops metrics with unknown names', () => {
    expect(
      filterMetricEnvelope(metricEnvelope('something.else'), true)
    ).toBeNull();
  });

  it('never touches non-metric items', () => {
    const envelope = feedbackEnvelope();
    expect(filterMetricEnvelope(envelope, false)).toBe(envelope);
  });
});

describe('with the envelope the SDK really builds', () => {
  // The other tests use hand-written envelopes. This one goes through the
  // installed SDK, so that an upgrade which renames the item type or reshapes
  // the payload fails here instead of silently disabling the filter.
  async function sdkMetricEnvelope(): Promise<EnvelopeLike> {
    const sent: EnvelopeLike[] = [];
    const client = new Sentry.BrowserClient({
      dsn: 'https://key@example.invalid/1',
      release: '1.2.3',
      integrations: [],
      stackParser: Sentry.defaultStackParser,
      transport: () => ({
        send: async envelope => {
          sent.push(envelope as unknown as EnvelopeLike);
          return {};
        },
        flush: async () => true,
      }),
    });
    const scope = new Sentry.Scope();
    scope.setClient(client);
    // No `beforeSendMetric` here, as in the Electron main process.
    Sentry.metrics.count(MetricName.CONNECT_RESULT, 1, {
      scope,
      attributes: {result: 'failure', hostname: 'ss.example.com'},
    });
    Sentry.metrics.count('something.else', 1, {scope});
    await client.flush(1000);
    return sent.find(isMetricEnvelope);
  }

  it('recognises it as a metric envelope', async () => {
    expect(await sdkMetricEnvelope()).toBeDefined();
  });

  it('drops it when data sharing is off', async () => {
    expect(filterMetricEnvelope(await sdkMetricEnvelope(), false)).toBeNull();
  });

  it('keeps only known metrics and allow-listed attributes', async () => {
    const envelope = await sdkMetricEnvelope();
    const before = metricsOf(envelope) as Array<
      SentMetric & {attributes: object}
    >;
    expect(before.map(m => m.name)).toEqual([
      MetricName.CONNECT_RESULT,
      'something.else',
    ]);
    expect(Object.keys(before[0].attributes)).toContain('hostname');

    const after = metricsOf(filterMetricEnvelope(envelope, true)) as Array<
      SentMetric & {attributes: object}
    >;
    expect(after.map(m => m.name)).toEqual([MetricName.CONNECT_RESULT]);
    expect(Object.keys(after[0].attributes).sort()).toEqual([
      'result',
      'sentry.release',
      'sentry.sdk.name',
      'sentry.sdk.version',
    ]);
    expect(after[0].trace_id).toMatch(/^[0-9a-f]{32}$/);
    expect(after[0].trace_id).not.toBe(before[0].trace_id);
  });
});

describe('isMetricEnvelope', () => {
  it('accepts an envelope that holds only metrics', () => {
    expect(isMetricEnvelope(metricEnvelope(MetricName.APP_START))).toBeTrue();
  });

  it('rejects feedback and crash reports', () => {
    expect(isMetricEnvelope(feedbackEnvelope())).toBeFalse();
    expect(isMetricEnvelope([{}, [[{type: 'event'}, {}]]])).toBeFalse();
  });

  it('rejects an envelope that mixes metrics with something else', () => {
    const [headers, items] = metricEnvelope(MetricName.APP_START);
    expect(
      isMetricEnvelope([headers, [...items, [{type: 'feedback'}, {}]]])
    ).toBeFalse();
  });

  it('rejects an empty envelope', () => {
    expect(isMetricEnvelope([{}, []])).toBeFalse();
  });
});

describe('makeConsentGatedTransport', () => {
  function makeFakeTransport(sent: EnvelopeLike[]) {
    return (): TransportLike<EnvelopeLike, {statusCode?: number}> => ({
      send: envelope => {
        sent.push(envelope);
        return Promise.resolve({statusCode: 200});
      },
      flush: () => Promise.resolve(true),
    });
  }

  it('drops queued metrics once consent is withdrawn', async () => {
    const sent: EnvelopeLike[] = [];
    const store = new MetricsConsentStore();
    store.set(true);
    const transport = makeConsentGatedTransport(
      store,
      makeFakeTransport(sent)
    )({});
    await transport.send(metricEnvelope(MetricName.APP_START));
    store.set(false);
    const response = await transport.send(metricEnvelope(MetricName.APP_START));
    expect(sent.length).toBe(1);
    // Success is reported so the offline queue does not retry it.
    expect(response).toEqual({});
  });

  it('still sends feedback without consent', async () => {
    const sent: EnvelopeLike[] = [];
    const transport = makeConsentGatedTransport(
      new MetricsConsentStore(),
      makeFakeTransport(sent)
    )({});
    await transport.send(feedbackEnvelope());
    expect(sent.length).toBe(1);
  });
});

describe('scrubAttributes', () => {
  it('keeps allow-listed primitive attributes', () => {
    expect(
      scrubAttributes({platform: 'android', 'os.major': 14, result: true})
    ).toEqual({platform: 'android', 'os.major': 14, result: true});
  });

  it('drops attributes that are not on the allow-list', () => {
    expect(
      scrubAttributes({
        platform: 'android',
        server: 'ss.example.com:443',
        'user.id': 'abc',
        message: 'dial tcp 1.2.3.4:443: timeout',
      })
    ).toEqual({platform: 'android'});
  });

  it('keeps the SDK release and environment but never user attributes', () => {
    expect(
      scrubAttributes({
        'sentry.release': '1.2.3',
        'sentry.environment': 'production',
        'sentry.sdk.name': 'sentry.javascript.browser',
        'sentry.sdk.version': '10.47.0',
        'user.id': 'abc',
        'user.email': 'a@b.c',
        'sentry.replay_id': 'r1',
      })
    ).toEqual({
      'sentry.release': '1.2.3',
      'sentry.environment': 'production',
      'sentry.sdk.name': 'sentry.javascript.browser',
      'sentry.sdk.version': '10.47.0',
    });
  });

  it('drops non-primitive values', () => {
    expect(
      scrubAttributes({
        platform: {nested: true},
        result: ['a'],
        phase: undefined,
        'error.code': null,
      })
    ).toEqual({});
  });

  it('handles undefined', () => {
    expect(scrubAttributes(undefined)).toEqual({});
  });
});

describe('makeBeforeSendMetric', () => {
  const metric = {
    name: MetricName.CONNECT_RESULT,
    value: 1,
    type: 'counter' as const,
    attributes: {result: 'failure', server: 'ss.example.com:443'},
  };

  it('drops metrics before consent', () => {
    const store = new MetricsConsentStore();
    expect(makeBeforeSendMetric(store)(metric)).toBeNull();
  });

  it('drops metrics with unknown names', () => {
    const store = new MetricsConsentStore();
    store.set(true);
    expect(
      makeBeforeSendMetric(store)({...metric, name: 'sentry.something'})
    ).toBeNull();
  });

  it('scrubs attributes of allowed metrics', () => {
    const store = new MetricsConsentStore();
    store.set(true);
    expect(makeBeforeSendMetric(store)(metric)).toEqual({
      ...metric,
      attributes: {result: 'failure'},
    });
  });
});

describe('SentryMetricsReporter', () => {
  const defaults = {platform: 'ios', 'app.version': '1.2.3'};

  it('emits nothing until consent is given', () => {
    const api = new FakeMetricsApi();
    const reporter = new SentryMetricsReporter(
      api,
      defaults,
      new MetricsConsentStore()
    );
    reporter.count(MetricName.APP_START);
    reporter.distribution(MetricName.CONNECT_DURATION, 100, 'millisecond');
    expect(api.counts).toEqual([]);
    expect(api.distributions).toEqual([]);
  });

  it('emits counts with default and scrubbed attributes', () => {
    const api = new FakeMetricsApi();
    const store = new MetricsConsentStore();
    const reporter = new SentryMetricsReporter(api, defaults, store);
    reporter.setConsent(true);
    reporter.count(MetricName.CONNECT_RESULT, {
      result: 'failure',
      'error.code': 'ERR_PROXY_SERVER_UNREACHABLE',
      hostname: 'ss.example.com',
    });
    expect(api.counts).toEqual([
      {
        name: MetricName.CONNECT_RESULT,
        value: 1,
        attributes: {
          platform: 'ios',
          'app.version': '1.2.3',
          result: 'failure',
          'error.code': 'ERR_PROXY_SERVER_UNREACHABLE',
        },
      },
    ]);
  });

  it('emits distributions with a unit', () => {
    const api = new FakeMetricsApi();
    const store = new MetricsConsentStore();
    const reporter = new SentryMetricsReporter(api, defaults, store);
    reporter.setConsent(true);
    reporter.distribution(MetricName.CONNECT_DURATION, 42, 'millisecond', {
      result: 'success',
    });
    expect(api.distributions).toEqual([
      {
        name: MetricName.CONNECT_DURATION,
        value: 42,
        unit: 'millisecond',
        attributes: {
          platform: 'ios',
          'app.version': '1.2.3',
          result: 'success',
        },
      },
    ]);
  });

  it('stops emitting when consent is withdrawn', () => {
    const api = new FakeMetricsApi();
    const store = new MetricsConsentStore();
    const reporter = new SentryMetricsReporter(api, defaults, store);
    reporter.setConsent(true);
    reporter.count(MetricName.APP_START);
    reporter.setConsent(false);
    reporter.count(MetricName.APP_START);
    expect(api.counts.length).toBe(1);
  });

  it('shares consent with the beforeSendMetric hook', () => {
    const store = new MetricsConsentStore();
    const reporter = new SentryMetricsReporter(
      new FakeMetricsApi(),
      defaults,
      store
    );
    const hook = makeBeforeSendMetric(store);
    const metric = {
      name: MetricName.APP_START,
      value: 1,
      type: 'counter' as const,
    };
    expect(hook(metric)).toBeNull();
    reporter.setConsent(true);
    expect(hook(metric)).not.toBeNull();
  });
});

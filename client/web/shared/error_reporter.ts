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

import * as Sentry from '@sentry/browser';
import type {Integration} from '@sentry/core';

import {
  isMetricEnvelope,
  makeConsentGatedTransport,
  MetricsConsentStore,
  metricsSentryOptions,
} from './metrics_reporter';

// Where the offline transport keeps the metrics it could not send.
const OFFLINE_DB_NAME = 'sentry-offline';
const OFFLINE_STORE_NAME = 'queue';

/**
 * Builds the transport: the usual fetch transport, filtered by the user's data
 * sharing choice, with an offline queue for metrics.
 *
 * Metrics that cannot be sent (for example while the network is blocked) are
 * kept and retried later, across app restarts. They are re-checked against
 * consent when they are finally sent.
 *
 * Only metrics are kept. A crash report or a feedback message that cannot be
 * sent is dropped, as it was before metrics existed, so that it is never left
 * in storage on the device.
 */
function makeTransport(metricsConsent: MetricsConsentStore) {
  const makeOfflineTransport = Sentry.makeBrowserOfflineTransport(
    makeConsentGatedTransport(metricsConsent, Sentry.makeFetchTransport)
  );
  // When the user turns data sharing off, forget the metrics that are still
  // waiting on the device. The store starts as "off" before the saved choice
  // is applied, so only a change from on to off counts.
  let wasEnabled = false;
  metricsConsent.subscribe(enabled => {
    if (wasEnabled && !enabled) {
      void clearQueuedMetrics();
    }
    wasEnabled = enabled;
  });
  return (options: Parameters<typeof makeOfflineTransport>[0]) =>
    makeOfflineTransport({
      ...options,
      dbName: OFFLINE_DB_NAME,
      storeName: OFFLINE_STORE_NAME,
      shouldStore: isMetricEnvelope,
    });
}

/**
 * Deletes the metrics kept on the device by the offline transport. Only
 * metrics are ever kept there. Never rejects: failing to clear the queue must
 * not affect the app, and the metrics in it are dropped when they are sent
 * anyway, since consent is checked again at that point.
 */
export function clearQueuedMetrics(
  dbName = OFFLINE_DB_NAME,
  storeName = OFFLINE_STORE_NAME
): Promise<void> {
  return new Promise(resolve => {
    try {
      const request = indexedDB.open(dbName);
      // Same schema as the SDK, in case this runs before it has opened the
      // database.
      request.onupgradeneeded = () =>
        request.result.createObjectStore(storeName);
      request.onerror = () => resolve();
      request.onsuccess = () => {
        const db = request.result;
        try {
          const transaction = db.transaction(storeName, 'readwrite');
          transaction.objectStore(storeName).clear();
          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onerror = transaction.onabort = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      };
    } catch {
      resolve();
    }
  });
}

export type Tags = {[id: string]: string | boolean | number};

export interface OutlineErrorReporter {
  sendFeedback(
    message: string,
    feedbackCategory: string,
    userEmail?: string,
    tags?: Tags
  ): Promise<string>;
}

export class SentryErrorReporter implements OutlineErrorReporter {
  /**
   * @param metricsConsent The user's data sharing choice. Metrics are
   *     filtered by it both when captured and when finally sent.
   */
  constructor(
    appVersion: string,
    dsn: string,
    private tags: Tags,
    metricsConsent: MetricsConsentStore = new MetricsConsentStore()
  ) {
    if (dsn) {
      Sentry.init({
        dsn,
        release: appVersion,
        integrations: getSentryBrowserIntegrations,
        transport: makeTransport(metricsConsent),
        ...metricsSentryOptions(metricsConsent),
      });
    }
    this.setUpUnhandledRejectionListener();
  }

  async sendFeedback(
    message: string,
    feedbackCategory: string,
    userEmail?: string,
    tags?: Tags
  ): Promise<string> {
    const combinedTags = {...this.tags, ...tags};
    return Sentry.captureFeedback({
      message: message,
      email: userEmail,
      tags: {
        category: feedbackCategory,
        ...combinedTags,
      },
    });
  }

  private setUpUnhandledRejectionListener() {
    // Chrome is the only browser that supports the unhandledrejection event.
    // This is fine for Android, but will not work in iOS.
    const unhandledRejection = 'unhandledrejection';
    window.addEventListener(
      unhandledRejection,
      (event: PromiseRejectionEvent) => {
        const reason = event.reason;
        const msg = reason.stack ? reason.stack : reason;
        Sentry.addBreadcrumb({message: msg, category: unhandledRejection});
      }
    );
  }
}

// Returns a list of Sentry browser integrations that maintains the default integrations,
// but replaces the Breadcrumbs integration with a custom one that only collects console statements.
// See https://docs.sentry.io/platforms/javascript/configuration/integrations/default/
export function getSentryBrowserIntegrations(
  defaultIntegrations: Integration[]
): Integration[] {
  const integrations = defaultIntegrations.filter(integration => {
    return integration.name !== 'Breadcrumbs';
  });
  const breadcrumbsIntegration = Sentry.breadcrumbsIntegration({
    console: true,
    dom: false,
    fetch: false,
    history: false,
    sentry: false,
    xhr: false,
  });
  integrations.push(breadcrumbsIntegration);
  return integrations;
}

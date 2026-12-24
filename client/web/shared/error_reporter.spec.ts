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

import {clearQueuedMetrics} from './error_reporter';

const STORE = 'queue';

function openDb(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

describe('clearQueuedMetrics', () => {
  let dbName: string;

  beforeEach(() => {
    dbName = `test-sentry-offline-${Date.now()}-${Math.random()}`;
  });

  afterEach(() => {
    indexedDB.deleteDatabase(dbName);
  });

  it('empties the queue kept by the offline transport', async () => {
    const db = await openDb(dbName);
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    await run(store.put('queued metric envelope', 1));
    await run(store.put('another one', 2));
    db.close();

    await clearQueuedMetrics(dbName, STORE);

    const after = await openDb(dbName);
    const count = await run(
      after.transaction(STORE, 'readonly').objectStore(STORE).count()
    );
    after.close();
    expect(count).toBe(0);
  });

  it('works while the transport still holds the database open', async () => {
    const held = await openDb(dbName);
    await run(
      held.transaction(STORE, 'readwrite').objectStore(STORE).put('queued', 1)
    );

    await clearQueuedMetrics(dbName, STORE);

    const count = await run(
      held.transaction(STORE, 'readonly').objectStore(STORE).count()
    );
    held.close();
    expect(count).toBe(0);
  });

  it('does nothing harmful when there is no queue yet', async () => {
    await expectAsync(clearQueuedMetrics(dbName, STORE)).toBeResolved();
  });
});

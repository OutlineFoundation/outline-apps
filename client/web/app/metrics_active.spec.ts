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

import {MAX_ACTIVE_GAP_DAYS, nextActiveReport, utcDay} from './metrics_active';

const at = (iso: string) => new Date(iso);

describe('utcDay', () => {
  it('uses the UTC date, whatever the time of day', () => {
    expect(utcDay(at('2026-12-14T00:00:00Z'))).toEqual('2026-12-14');
    expect(utcDay(at('2026-12-14T23:59:59Z'))).toEqual('2026-12-14');
    expect(utcDay(at('2026-12-14T23:30:00-05:00'))).toEqual('2026-12-15');
  });
});

describe('nextActiveReport', () => {
  it('sends a first report when nothing is remembered', () => {
    expect(nextActiveReport(undefined, at('2026-12-14T10:00:00Z'))).toEqual({
      day: '2026-12-14',
      attributes: {'first.report': true},
    });
  });

  it('sends nothing more on the same day', () => {
    expect(nextActiveReport('2026-12-14', at('2026-12-14T23:59:00Z'))).toEqual({
      day: '2026-12-14',
    });
  });

  it('reports a gap of one day on the next day', () => {
    expect(nextActiveReport('2026-12-14', at('2026-12-15T00:00:01Z'))).toEqual({
      day: '2026-12-15',
      attributes: {'first.report': false, 'days.since.last': 1},
    });
  });

  it('counts days across months, years and leap days', () => {
    const gap = (last: string, now: string) =>
      nextActiveReport(last, at(now)).attributes['days.since.last'];
    expect(gap('2026-12-30', '2027-01-02T12:00:00Z')).toBe(3);
    expect(gap('2028-02-28', '2028-03-01T12:00:00Z')).toBe(2);
    expect(gap('2026-01-01', '2026-12-14T12:00:00Z')).toBe(347);
  });

  it('reports the longest gap exactly and anything longer as one more', () => {
    const gap = (last: string) =>
      nextActiveReport(last, at('2026-12-14T12:00:00Z')).attributes[
        'days.since.last'
      ];
    expect(gap('2025-12-14')).toBe(MAX_ACTIVE_GAP_DAYS);
    expect(gap('2025-12-13')).toBe(MAX_ACTIVE_GAP_DAYS + 1);
    expect(gap('2020-01-01')).toBe(MAX_ACTIVE_GAP_DAYS + 1);
  });

  it('starts again without reporting when the remembered day is in the future', () => {
    expect(nextActiveReport('2026-12-20', at('2026-12-14T12:00:00Z'))).toEqual({
      day: '2026-12-14',
    });
  });

  it('treats an unreadable remembered day as never reported', () => {
    for (const lastDay of ['', 'yesterday', '2026-13-45', '14/12/2026']) {
      expect(
        nextActiveReport(lastDay, at('2026-12-14T12:00:00Z')).attributes
      ).toEqual({'first.report': true});
    }
  });

  it('counts each installation once over a window of days', () => {
    // Three installations and the days of December on which they are opened.
    const usage = [[1, 2, 3, 9], [5, 6], [8]];
    // What reaches the server: for each day, the gaps of that day's reports.
    const reports: Array<{day: number; first: boolean; gap?: number}> = [];
    for (const days of usage) {
      let last: string | undefined;
      for (const d of days) {
        const now = at(`2026-12-${String(d).padStart(2, '0')}T12:00:00Z`);
        const report = nextActiveReport(last, now);
        last = report.day;
        reports.push({
          day: d,
          first: report.attributes['first.report'] === true,
          gap: report.attributes['days.since.last'] as number | undefined,
        });
      }
    }
    const uniqueOver = (start: number, end: number) =>
      reports.filter(
        r =>
          r.day >= start &&
          r.day <= end &&
          (r.first || r.gap >= r.day - start + 1)
      ).length;
    expect(uniqueOver(1, 10)).toBe(3);
    expect(uniqueOver(2, 4)).toBe(1);
    expect(uniqueOver(4, 7)).toBe(1);
    expect(uniqueOver(6, 9)).toBe(3);
    expect(uniqueOver(9, 9)).toBe(1);
    expect(uniqueOver(10, 12)).toBe(0);
  });
});

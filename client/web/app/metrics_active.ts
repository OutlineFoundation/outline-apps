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
 * Counting active installations without identifying them.
 *
 * The app reports that it is active at most once per UTC day, and remembers
 * only the last day it did so. Each report says how many days have passed
 * since the previous one. No identifier is involved: the number of distinct
 * installations active over any window of days is the number of reports that
 * are the first of their installation in that window, which are the reports
 * whose gap reaches back before the start of the window.
 *
 * For example, over days D1 to D10: all the reports of D1, plus the reports of
 * D2 with a gap of 2 days or more, plus the reports of D3 with a gap of 3 days
 * or more, and so on; a first report always counts.
 */

import {MetricAttributes} from '../shared/metrics_reporter';

/** The longest gap reported exactly. A longer one is reported as one more. */
export const MAX_ACTIVE_GAP_DAYS = 365;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/** Returns the UTC day of `date`, as `YYYY-MM-DD`. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysBetween(earlierDay: string, laterDay: string): number {
  return Math.round(
    (Date.parse(`${laterDay}T00:00:00Z`) -
      Date.parse(`${earlierDay}T00:00:00Z`)) /
      MS_PER_DAY
  );
}

export interface ActiveReport {
  /** The day to remember as the last one reported. */
  readonly day: string;
  /** The attributes of the report to send, or undefined if none is due. */
  readonly attributes?: MetricAttributes;
}

/**
 * Decides whether a report is due.
 *
 * @param lastDay The last day reported, as remembered on the device, or
 *     undefined if the app has never reported.
 * @param now The current time.
 */
export function nextActiveReport(
  lastDay: string | undefined,
  now: Date
): ActiveReport {
  const day = utcDay(now);
  if (
    lastDay === undefined ||
    !DAY_FORMAT.test(lastDay) ||
    Number.isNaN(Date.parse(`${lastDay}T00:00:00Z`))
  ) {
    return {day, attributes: {'first.report': true}};
  }
  const gap = daysBetween(lastDay, day);
  if (gap === 0) {
    return {day};
  }
  if (gap < 0) {
    // The remembered day is in the future, so the clock was wrong then or is
    // wrong now. Start again from today without reporting.
    return {day};
  }
  return {
    day,
    attributes: {
      'first.report': false,
      'days.since.last': Math.min(gap, MAX_ACTIVE_GAP_DAYS + 1),
    },
  };
}

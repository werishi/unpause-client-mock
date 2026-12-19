/**
 * "Today"-dependent buddy rules, kept apart from `buddy.ts` and `day.ts`.
 *
 * Both functions are pure: the caller passes the clock (`now`) or the date
 * string in, so tests can pin a time such as 00:30 local in a zone east of
 * UTC without mocking `Date`. No React, Next, store or repo imports are
 * allowed here (profile layer rule: `lib/domain/` must not import React or
 * any framework module).
 *
 * This file exists separately because pages are not under test, and the
 * "upcoming shared activity" rule had to move somewhere a test can import it.
 * It is a new file rather than an addition to `buddy.ts` or `day.ts` because
 * those two were being edited by a parallel ticket (calendar-day arithmetic)
 * when this one was built; a new file could not collide with that edit.
 */

import { DATE_LABEL_LOCALE, localDateString } from "./day";

/**
 * Returns the shared activities whose date is today or later, in input order.
 *
 * "Today" is the browser's local calendar date, computed with
 * `localDateString(now)`. It must never come from `now.toISOString()`, which
 * is UTC: at 00:30 local time in Berlin the UTC date is still yesterday, so an
 * activity planned for today would count as past and vanish from the buddy
 * page. Items carry "YYYY-MM-DD" dates, so a string comparison orders them
 * correctly.
 *
 * The generic `{ date: string }` bound lets the page pass its store items
 * without this domain file importing the store's type.
 */
export function upcomingSharedActivities<T extends { date: string }>(
  items: T[],
  now: Date,
): T[] {
  const today = localDateString(now);
  return items.filter((item) => item.date >= today);
}

/**
 * Returns the English long weekday name ("Thursday") of a "YYYY-MM-DD" date.
 *
 * The date is built with the local constructor `new Date(y, m - 1, d)`.
 * `new Date(iso)` would parse the string as UTC midnight, which west of UTC
 * is still the previous local day and would show the previous weekday.
 */
export function weekdayName(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(DATE_LABEL_LOCALE, { weekday: "long" });
}

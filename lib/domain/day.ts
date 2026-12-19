/**
 * Local-date arithmetic helpers.
 *
 * All functions accept their date values as parameters so callers do not need
 * to mock the clock in tests.  No React, Next, store or repo imports are
 * allowed in this file (profile layer rule: `lib/domain/` must not import
 * React or any framework module).
 *
 * The `localDateString` function exists because `new Date().toISOString()` is
 * UTC: a 00:30 browser-local check-in in Berlin returns the previous calendar
 * day as the date string.  Every site in the app that produces a "today"
 * string must call `localDateString(new Date())` instead.
 *
 * Rule for calendar-day arithmetic: every computation over calendar days in
 * this repository (adding or subtracting days, counting the days between two
 * dates, numbering a day for a daily rotation, listing the recent days) goes
 * through the helpers in this file — `addDays`, `daysBetween`, `dayNumber` and
 * `recentDays` — and is never re-implemented in a domain module.  The helpers
 * use the UTC method (parse "YYYY-MM-DD" with `Date.UTC`, step in whole
 * 86 400 000 ms days, read back with the `getUTC*` getters), so the answer
 * never depends on the browser's zone and a DST change, which moves a local
 * clock hour but never a UTC calendar date, cannot shift a result.  The helpers
 * never read the clock: "today" itself is still produced only by
 * `localDateString(new Date())` at the call site and passed in.
 */

/**
 * Parses a "YYYY-MM-DD" string to the UTC milliseconds of that date's
 * midnight.  Module-private: the single parse site for the UTC-method helpers
 * below.  Never replace it with `new Date(iso)`, which a later edit could
 * accidentally change to a local-time parse.
 */
function parseUtcMs(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Adds `n` calendar days (negative to go back) to a "YYYY-MM-DD" string and
 * returns the result as "YYYY-MM-DD".
 *
 * Uses UTC arithmetic, so a DST change between the two dates cannot shift the
 * result: DST moves a local clock hour, never a UTC calendar date.
 */
export function addDays(iso: string, n: number): string {
  const dt = new Date(parseUtcMs(iso) + n * 86_400_000);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dy = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${dy}`;
}

/**
 * Returns a whole-number index of the calendar day: the number of days since
 * 1970-01-01.  Consecutive dates give consecutive numbers, which is what a
 * daily rotation (`dayNumber(today) % items.length`) needs.
 *
 * The argument must come from `localDateString(...)` and never from
 * `toISOString()`: a UTC-derived string would shift the daily rotation to
 * yesterday's value for a viewer east of UTC between local midnight and UTC
 * midnight.  The helper takes a string rather than a `Date` so the caller keeps
 * deciding which date is meant.
 */
export function dayNumber(iso: string): number {
  return Math.floor(parseUtcMs(iso) / 86_400_000);
}

/**
 * Returns the `count` calendar days ending at `today`, newest first:
 * index 0 is `today` and the last index is the earliest day
 * (`addDays(today, -(count - 1))`).  This is the order the weekly views
 * already use.
 */
export function recentDays(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(today, -i));
}

/**
 * Returns the browser's local calendar date as "YYYY-MM-DD".
 *
 * Use this everywhere a "today" string is produced from `new Date()`.
 * Never use `new Date().toISOString().slice(0, 10)` — that is UTC, not local,
 * and produces the previous calendar day for any session that begins between
 * local midnight and UTC midnight (e.g. Europe/Berlin in winter).
 */
export function localDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Number of whole calendar days between two "YYYY-MM-DD" strings.
 *
 * Always non-negative: `|b − a|`.  The strings are parsed as UTC calendar
 * dates via `Date.UTC` so the result is stable regardless of the browser's
 * local timezone — there is no "T00:00:00" local-midnight ambiguity when the
 * input is already a pure date string and arithmetic is done in UTC.
 */
export function daysBetween(a: string, b: string): number {
  return Math.abs(dayNumber(b) - dayNumber(a));
}

/**
 * Returns `true` when the user was last seen at least `gap` days before today.
 *
 * The mount effect and `loadPersona` both check this *before* writing the new
 * `lastOpenedDate`.  If the write happened first, `daysBetween(today, today)`
 * would always be 0 and the welcome-back screen would never appear.
 *
 * @param lastOpened - stored "YYYY-MM-DD" from the previous session, or `null`
 *   for a first-time user (returns `false`).
 * @param today - today's local date string, produced by `localDateString(new Date())`.
 * @param gap - minimum number of days absent before the screen is shown
 *   (`WELCOME_BACK_GAP_DAYS = 4`).
 */
export function isWelcomeBackDue(
  lastOpened: string | null,
  today: string,
  gap: number
): boolean {
  if (lastOpened === null) return false;
  return daysBetween(lastOpened, today) >= gap;
}

/**
 * Returns the latest date string from a non-empty array, or `null` for an
 * empty one.
 *
 * ISO 8601 "YYYY-MM-DD" strings sort lexicographically in date order, so a
 * descending sort and `[0]` is both correct and allocation-cheap.
 */
export function latestDate(dates: string[]): string | null {
  if (dates.length === 0) return null;
  return [...dates].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))[0];
}

/**
 * Returns `true` when the YYYY-MM-DD date string falls on a Monday.
 *
 * Parts are parsed from the string and passed to `new Date(year, month - 1, day)`
 * (local-time constructor), not to `new Date(isoString)`. `new Date(isoString)`
 * parses at UTC midnight and shifts the calendar day for any session between
 * local midnight and UTC midnight — the same UTC-trap documented for
 * `localDateString` above. The local-time constructor always produces the correct
 * calendar day regardless of the browser's timezone.
 *
 * `Date.prototype.getDay()` returns 1 for Monday (0 = Sunday, 1 = Monday,
 * …, 6 = Saturday).
 */
export function isMonday(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).getDay() === 1;
}

/**
 * Returns `true` when the YYYY-MM-DD date string is the first day of its month.
 *
 * Uses the same parts-based parsing as `isMonday` to avoid the UTC midnight trap
 * (see `localDateString` above): `day` is read directly from the string rather
 * than from a `Date` constructed with an ISO string.
 */
export function isFirstOfMonth(date: string): boolean {
  const [, , day] = date.split('-').map(Number);
  return day === 1;
}

/**
 * The locale every printed date label passes to `toLocaleDateString`
 * (`formatDayLabel` here, `eligibleDays` in `buddy.ts`, `weekdayName` in
 * `buddy-today.ts`).
 *
 * It is fixed rather than left to the runtime so that labels do not follow
 * the browser's locale: the mockup's text is English-only, and a German
 * browser would otherwise print "20. Okt. 2026" or "Mo" next to English copy.
 *
 * This is not the document language. That is the `<html lang>` attribute in
 * `app/layout.tsx`, which must be changed separately.
 *
 * Two label sites take no locale at all and are English by hand, so changing
 * this constant does not reach them: `MONTH_NAMES` in `app/look-back/page.tsx`
 * and `WEEKDAY_INITIALS` in `components/WeekStrip.tsx`. Whoever later changes
 * the app's language has to change those two as well.
 */
export const DATE_LABEL_LOCALE = "en-GB";

/**
 * Formats a "YYYY-MM-DD" string as a short display label, e.g. "20 Oct 2026".
 *
 * This is the formatter for full printed dates (therapist hub, share
 * preview). It builds the date with the local-time constructor, as
 * `isMonday` does, because `new Date(iso).toLocaleDateString()` parses at UTC
 * midnight and shows the previous day in any timezone west of UTC.
 * The locale comes from `DATE_LABEL_LOCALE` above.
 */
export function formatDayLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(DATE_LABEL_LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

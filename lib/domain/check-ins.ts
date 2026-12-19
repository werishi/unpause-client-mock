/**
 * Read-side rules over the energy check-in history (`checkIns` in the user's
 * history). Pure: no React, no store, no repo import, so Vitest runs it in the
 * node environment.
 */

import type { CheckIn, EnergyLevel } from './types';

/**
 * Reduces the append-only check-in history to one energy value per date.
 *
 * Rule: a date counts once, and the last row of that date wins. Several rows
 * can share a date ("Change energy" on Today appends a second answer; a seeded
 * day-0 row can be followed by a live one). The values are never averaged,
 * because an average of `low` and `high` would be an answer the person never
 * gave, and never ranked, because the latest answer is the one that counts.
 *
 * Premise: `checkIns` is in the order its rows were appended. If anything ever
 * sorts or reorders that array, "last" becomes the wrong row and this function
 * silently returns a stale answer.
 *
 * Takes no date range on purpose: each energy feature filters the output with
 * the date helpers of `lib/domain/day.ts`, the one home for date logic.
 *
 * Returns new `{ date, energy }` objects sorted ascending by date (plain string
 * comparison, sound because every writer stores zero-padded `YYYY-MM-DD`).
 * Only `date` and `energy` are copied: seeded rows carry `id` and `personaId`
 * at run time, and returning the stored row would leak them to callers. The
 * input array and its objects are never mutated. Empty input gives `[]`.
 */
export function energyPerDay(checkIns: readonly CheckIn[]): CheckIn[] {
  const byDate = new Map<string, EnergyLevel>();
  for (const checkIn of checkIns) {
    byDate.set(checkIn.date, checkIn.energy);
  }

  const result: CheckIn[] = [];
  for (const [date, energy] of byDate) {
    result.push({ date, energy });
  }

  result.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return result;
}

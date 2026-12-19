/**
 * Store state — shared hydration layer for `user-store.tsx`.
 *
 * This file is the only place that:
 *  - defines `UserDataState` (the flat persisted blob type), and
 *  - implements `buildInitialState` and `hydrate` (the two functions the provider calls at mount).
 *
 * No `"use client"` directive. Pure TypeScript — no React, no hooks, no browser APIs.
 *
 * Active slices: CoreState, PlanState, LookBackState, DigestState, BuddyState, SafetyState,
 * SharingState, BannerState.
 *
 * To add a new slice later: (1) create `lib/store/{name}-slice.ts`; (2) add `& {Name}State` to
 * `UserDataState`; (3) add `...{NAME}_DEFAULTS` to `buildInitialState()`'s return and
 * re-allocate any arrays that slice introduces.
 */

import { CoreState, CORE_DEFAULTS, WELCOME_BACK_GAP_DAYS } from './core-slice';
import { PlanState, PLAN_DEFAULTS } from './plan-slice';
import { LookBackState, LOOK_BACK_DEFAULTS } from './look-back-slice';
import { DigestState, DIGEST_DEFAULTS } from './digest-slice';
import { BuddyState, BUDDY_DEFAULTS } from './buddy-slice';
import { SafetyState, SAFETY_DEFAULTS } from './safety-slice';
import { SharingState, SHARING_DEFAULTS, resolveSharing } from './sharing-slice';
import { BannerState, BANNER_DEFAULTS } from './banner-slice';
import { daysBetween } from '@/lib/domain/day';

// ---------------------------------------------------------------------------
// Flat blob type
// ---------------------------------------------------------------------------

/**
 * localStorage key under which the whole demo state (`UserDataState`) is persisted. This key is
 * frozen: a structural change of the stored entry must keep it and add a format version and an
 * upgrade step instead, as designed in
 * `ticket:unpause/versioned-stored-data-format-so-format-change-keeps-user-s`, Section 2.3.
 * Bumping the key makes the app stop reading every demo user's own entries (saved plan, history,
 * safety-plan lines) and deletes them; tests/user-store.test.ts pins the value for that reason.
 */
export const STORAGE_KEY = "unpause.demo.v2";

/**
 * The complete persisted blob stored under `STORAGE_KEY`. Defined as an intersection of every
 * active slice's state type so that TypeScript enforces all fields are present in the context
 * value and in `buildInitialState()`.
 *
 * **Do not import this type into any `*-slice.ts` file.** Each slice knows only its own state
 * type; slices are composed here, not inside each other.
 */
export type UserDataState = CoreState &
  PlanState &
  LookBackState &
  DigestState &
  BuddyState &
  SafetyState &
  SharingState &
  BannerState;

// ---------------------------------------------------------------------------
// buildInitialState
// ---------------------------------------------------------------------------

/**
 * Returns a fresh `UserDataState` with all slice defaults applied and all array fields freshly
 * allocated.
 *
 * **Why fresh arrays?** `{ ...CORE_DEFAULTS }` is a shallow copy, so
 * `{ ...CORE_DEFAULTS }.log` is the *same array object* as `CORE_DEFAULTS.log`. A push on the
 * returned object would silently mutate the constant, breaking the "no reducer mutates defaults"
 * invariant (test case 8). The explicit array literals below are what prevent that.
 *
 * Called by:
 *  - `hydrate()` as the base for the state merge (gives new slice fields their defaults when the
 *    saved blob predates the slice).
 *  - The provider's mount-effect no-blob branch.
 *  - `resetDemoData()` in the provider.
 */
export function buildInitialState(): UserDataState {
  return {
    ...CORE_DEFAULTS,
    ...PLAN_DEFAULTS,
    ...LOOK_BACK_DEFAULTS,
    ...DIGEST_DEFAULTS,
    ...BUDDY_DEFAULTS,
    ...SAFETY_DEFAULTS,
    ...SHARING_DEFAULTS,
    // BannerState: two nullable strings, nothing to re-allocate. No STORAGE_KEY bump and no
    // migration: an old blob gains null for both fields because hydrate() spreads parsed state
    // over buildInitialState() (same basis as SafetyState/SharingState). Valid only while
    // hydrate() keeps that defaults-first spread.
    ...BANNER_DEFAULTS,
    // Freshly allocated arrays — do not remove; see doc comment above.
    log: [],
    checkIns: [],
    reasonIds: [],
    templateIds: [],
    valueIds: [],
    // PlanState object fields re-allocated to avoid sharing PLAN_DEFAULTS references.
    activityOverrides: {},
    // LookBackState array and object fields re-allocated to avoid sharing LOOK_BACK_DEFAULTS references.
    comebackGrants: [],
    rewardsReached: [],
    reviewSeen: { week: null, month: null },
    // DigestState array and object fields re-allocated to avoid sharing DIGEST_DEFAULTS references.
    interests: [],
    digestTimes: [],
    mediaMinutesByDate: {},
    media: { estimateMinutes: null, budgetMinutes: null },
    // BuddyState array re-allocated to avoid sharing BUDDY_DEFAULTS reference.
    sharedActivities: [],
    // SafetyState outer and inner arrays re-allocated to avoid sharing SAFETY_DEFAULTS references.
    // No migration and no STORAGE_KEY change: a blob saved before this slice existed gains these
    // defaults on load because hydrate() spreads parsed state over buildInitialState(). That holds
    // only while hydrate() keeps its defaults-first spread; if it changes, this slice needs an
    // explicit migration.
    safetyEntries: [[], [], [], [], [], []],
    // SharingState object and array re-allocated to avoid sharing SHARING_DEFAULTS references.
    // Same no-migration basis as SafetyState: old blobs gain these via hydrate()'s top-level spread.
    therapist: null,
    sharing: resolveSharing({}),
    homework: [],
  };
}

// ---------------------------------------------------------------------------
// hydrate
// ---------------------------------------------------------------------------

/**
 * localStorage key under which the boot code keeps a stored entry that `hydrate()` could not use,
 * so the fresh state written to the main key does not destroy the only copy of it.
 */
export const SET_ASIDE_STORAGE_KEY = "unpause.demo.v2.unreadable";

/**
 * Result of `hydrate()`. `setAsideRaw` is the raw stored text when a stored entry existed and
 * could not be used (the caller keeps it under `SET_ASIDE_STORAGE_KEY`); otherwise `null`.
 */
export type HydrateResult = {
  state: UserDataState;
  welcomeBackDue: boolean;
  setAsideRaw: string | null;
};

/**
 * Parses a raw localStorage blob and returns the hydrated state plus the welcome-back flag.
 *
 * **Order constraint:** `welcomeBackDue` is computed from `parsed.lastOpenedDate` **before** the
 * merge writes `lastOpenedDate: today`. If the write happened first, `daysBetween(today, today)`
 * is always 0 and the welcome-back screen never shows. This matches the comment in `user-store.tsx`
 * at lines 214–215 and concept §2.0 "order the mount effect must keep".
 *
 * **New slice fields:** the `{ ...buildInitialState(), ...parsed }` spread gives any field that
 * the current code knows about but the saved blob predates its defaults (concept §2.0,
 * "two deliberate behaviour changes").
 *
 * **Missing date:** a `lastOpenedDate` that is null, missing or empty means "no gap"
 * (`welcomeBackDue: false`) and the entry loads normally. The app itself saves `null` before the
 * first open is recorded, so treating it as unusable would discard a real person's data.
 *
 * **Error handling:** the body is wrapped in a catch-all try/catch. A stored entry that cannot be
 * used — truncated or invalid JSON, a top-level value that is not an object (JSON `null`, a number,
 * a string, an array), or anything else that throws — falls back to a fresh state with
 * `lastOpenedDate: today` and `welcomeBackDue: false`, and returns the unchanged stored text as
 * `setAsideRaw` so the caller can keep it under `SET_ASIDE_STORAGE_KEY` before the fresh state
 * overwrites the main entry. `setAsideRaw` is `null` when there was no stored entry (`raw === null`)
 * and on every successful load. Only the top-level type is checked; individual fields are not
 * validated, so a wrong field type inside an object still loads through the spread.
 *
 * @param raw   - Raw JSON string from localStorage, or null if no blob exists.
 * @param today - ISO date string for the current local date (e.g. "2026-10-18").
 */
export function hydrate(raw: string | null, today: string): HydrateResult {
  const fallback = (setAsideRaw: string | null): HydrateResult => ({
    state: { ...buildInitialState(), lastOpenedDate: today },
    welcomeBackDue: false,
    setAsideRaw,
  });

  if (raw === null) {
    return fallback(null);
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parsed: any = JSON.parse(raw);

    // A non-object would be spread as garbage keys (or as nothing) and the stored text overwritten
    // without a copy; JSON null must reach the catch so it is set aside.
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("stored entry is not an object");
    }

    // Compute the gap BEFORE overwriting lastOpenedDate — reversed, the gap is always 0.
    const storedDate: unknown = parsed.lastOpenedDate;
    const welcomeBackDue: boolean =
      typeof storedDate === "string" && storedDate !== ""
        ? daysBetween(storedDate, today) >= WELCOME_BACK_GAP_DAYS
        : false;

    const state: UserDataState = {
      ...buildInitialState(),
      ...parsed,
      lastOpenedDate: today,
    };

    return { state, welcomeBackDue, setAsideRaw: null };
  } catch {
    // Only reachable when raw !== null, so raw is exactly the stored text that must be kept.
    return fallback(raw);
  }
}

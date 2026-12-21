"use client";

/**
 * Durable user state store for the Unpause demo.
 *
 * Owns the persona selection, the active reason/template/value lists, the
 * activity log, and the check-in history. State survives page reloads via
 * localStorage. `FlowProvider` is deliberately memory-only (one session's
 * in-progress flow); adding persistence there would break its hydration
 * invariant. This provider is the separate container that keeps both stores'
 * invariants intact.
 *
 * Hydration rule (from ScaffoldAndCiMap.md): the first render — server
 * prerender and first client render — must produce identical output. Therefore
 * localStorage is never read during that first render. `useState(buildInitialState())`
 * sets the initial value; the boot snapshot (localStorage + today's date) is
 * read once per page load through `useSyncExternalStore`, whose server snapshot
 * is `null` during hydration, and applied in render while `hydrated` is false.
 * A missing or corrupt blob silently falls back to the initial defaults.
 */

import React, { createContext, useContext, useState, useSyncExternalStore } from "react";
import type { LogEntry, CheckIn } from "@/lib/domain/types";
import { getPersonas, getPersonaSeed, getPersonaMediaSeed } from "@/lib/repo/persona-repo";
import { addDays, localDateString, isWelcomeBackDue, latestDate } from "@/lib/domain/day";
import { WELCOME_BACK_GAP_DAYS } from "./core-slice";
import { setSafetyEntries as reduceSetSafetyEntries } from "./safety-slice";
import { resolveSharing, sharingFromPersona } from "./sharing-slice";
import { userActions, bindActions } from "./user-actions";
import type { BoundActions } from "./user-actions";
import type { ShareType } from "@/lib/domain/sharing";
import { buildInitialState, hydrate, SET_ASIDE_STORAGE_KEY, STORAGE_KEY } from "./store-state";
import type { UserDataState } from "./store-state";
import {
  reportSaveRefused,
  dismissSaveNotice,
  getSaveNoticePhase,
  getServerSaveNoticePhase,
  subscribeSaveNotice,
} from "./save-notice-store";

// Re-exported so page importers reach it from the same path as the store hooks.
// No runtime code added; no circular import — plan-slice does not import from here.
export type { ActivityOverridePatch } from "./plan-slice";

// ─── Persist helper ───────────────────────────────────────────────────────────

/**
 * Writes the full state blob to localStorage. The try/catch is required:
 * storage throws in private-browsing mode, on quota exceeded, and in Vitest
 * environments.
 *
 * Returns whether the write worked, so a caller can tell the person that a
 * change was not saved on this device. It never throws: when it returns false
 * the app keeps working in memory and the caller's in-memory update still runs.
 */
function persist(s: UserDataState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    return true;
  } catch {
    // Storage unavailable — continue in-memory only.
    return false;
  }
}

// ─── Boot snapshot (read once per page load) ─────────────────────────────────

/**
 * The state and session date the provider adopts once hydration has finished.
 * `setAsideNotice` is true when this boot copied an unreadable stored entry to
 * `SET_ASIDE_STORAGE_KEY`; it feeds the provider's non-persisted notice flag.
 */
type BootSnapshot = { state: UserDataState; today: string; setAsideNotice: boolean };

/**
 * Cache for `getClientBoot`. Mandatory, not an optimisation: React calls
 * `getSnapshot` repeatedly and requires an identical value while nothing
 * changed, and `hydrate()` is not idempotent (after the first persist,
 * `lastOpenedDate` is today, so a recompute would clear `welcomeBackDue`).
 *
 * Premise: the provider is mounted exactly once, in `app/layout.tsx`, and never
 * remounts on navigation. If it ever remounted within one page load, it would
 * re-apply this cached snapshot instead of re-reading storage, so every change
 * made since load (including `resetDemoData`) would be lost on that remount.
 */
let bootSnapshot: BootSnapshot | null = null;

/** The boot snapshot never changes after it is computed, so nothing to subscribe to. */
function subscribeNever(): () => void {
  return () => {};
}

/**
 * Server snapshot: `null` on the static prerender and during client hydration,
 * so both render the `buildInitialState()` seed and their HTML matches.
 */
function getServerBoot(): BootSnapshot | null {
  return null;
}

/**
 * Client snapshot: derives today, reads and rehydrates the stored blob, drops
 * the stale v1 blob and persists the hydrated state — all on the first call,
 * once per page load. Running the persist here (not in a later effect) keeps
 * it before any child renders with `hydrated === true`; a provider effect
 * would run after child effects of the same commit (e.g. look-back's
 * `markRewardReached`) and overwrite storage with the pre-action state.
 *
 * Unreadable entry: when `hydrate()` reports `setAsideRaw` (it alone decides an
 * entry is unusable), the raw text is first copied to `SET_ASIDE_STORAGE_KEY`,
 * replacing any older copy (one copy only, no numbering). If that copy fails,
 * the persist is skipped and the boot runs in memory only, so the person's
 * original entry stays exactly where it is: losing it would break the promise
 * that nothing earned is lost, while running in memory costs nothing here.
 */
function getClientBoot(): BootSnapshot {
  if (bootSnapshot !== null) return bootSnapshot;

  const todayVal = localDateString(new Date());

  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage unavailable — keep initial state.
  }

  // Remove stale v1 blob; failure here must not abort the rest of the boot.
  try {
    localStorage.removeItem("unpause.demo.v1");
  } catch {
    // Storage unavailable — ignore.
  }

  // hydrate() computes welcomeBackDue from the STORED lastOpenedDate before
  // overwriting it with today — reversing the order suppresses the welcome-back
  // screen (see store-state.ts hydrate doc comment and original line 214–215).
  const result = hydrate(raw, todayVal);
  const hydratedState: UserDataState = {
    ...result.state,
    welcomeBackDue: result.welcomeBackDue,
  };

  // Set the unreadable entry aside BEFORE the persist below overwrites it.
  let setAsideNotice = false;
  let skipPersist = false;
  if (result.setAsideRaw !== null) {
    try {
      localStorage.setItem(SET_ASIDE_STORAGE_KEY, result.setAsideRaw);
      setAsideNotice = true;
    } catch {
      // Copy failed — leave the original entry untouched and run in memory.
      skipPersist = true;
    }
  }
  // Result discarded: the boot write saves nothing the person entered, so its refusal is not reported.
  if (!skipPersist) persist(hydratedState);

  bootSnapshot = { state: hydratedState, today: todayVal, setAsideNotice };
  return bootSnapshot;
}

// ─── Context type ─────────────────────────────────────────────────────────────

/**
 * Derived, not listed: the persisted fields come from `UserDataState` and the
 * actions from the `userActions` table, so the table is the only place an
 * action is registered and a missing one is a compile error. `sharing` is
 * overridden because the value passes the stored partial through
 * `resolveSharing`; `Omit` keeps the partial from colliding with it.
 */
export type UserDataContext =
  { hydrated: boolean; today: string } &
  Omit<UserDataState, "sharing"> &
  { sharing: Record<ShareType, boolean> } &
  BoundActions<typeof userActions> & {
  /**
   * True from the boot in which an unreadable stored entry was copied to the
   * set-aside key successfully, until dismissed. React state only, never in
   * `UserDataState` and never persisted, so a reload cannot show the notice
   * twice. Read only by `StorageNotice`.
   */
  setAsideNotice: boolean;
  /** Hides the set-aside notice for the rest of the page load; writes nothing to storage. */
  dismissSetAsideNotice: () => void;
  /**
   * True while the "change not saved on this device" notice shows: from the
   * first refused write of a person's change until dismissed, at most once per
   * page load. Page-load state only, never in `UserDataState` and never
   * persisted. Read only by `StorageNotice`.
   */
  saveFailedNotice: boolean;
  /** Hides the save-refused notice for the rest of the page load; writes nothing to storage. */
  dismissSaveFailedNotice: () => void;
  // Provider functions (not table entries: they return a value, write storage
  // themselves, or are page-load state that must never be saved)
  /** Loads a demo persona; returns the applied state, or null (nothing persisted) for an unknown id. */
  loadPersona: (id: string) => UserDataState | null;
  /** Clears stored user data and returns the fresh initial state it applied; never touches the gate key. */
  resetDemoData: () => UserDataState;
  /** Replaces all six Stanley-Brown steps' entries at once. Stores copies; does not normalise. */
  setSafetyEntries: (entries: string[][]) => void;
};

// ─── Context ──────────────────────────────────────────────────────────────────

const UserDataCtx = createContext<UserDataContext | null>(null);

/**
 * Returns the UserDataContext value.
 * Throws when called outside a UserDataProvider — the null default is
 * intentional to make misuse fail loudly at development time rather than
 * silently producing empty arrays.
 */
export function useUserData(): UserDataContext {
  const ctx = useContext(UserDataCtx);
  if (ctx === null) {
    throw new Error("useUserData must be used within UserDataProvider");
  }
  return ctx;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

/**
 * Wraps children with durable user state.
 *
 * Must be placed above any component that calls `useUserData`. The parent is
 * responsible for ensuring the provider is rendered only once in the tree
 * (typically in a root layout). State is initialised to `buildInitialState()`
 * so the server prerender and first client render produce identical HTML; the
 * boot snapshot is then read once per page load via `useSyncExternalStore` and
 * applied in render while `hydrated` is false.
 */
export function UserDataProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<UserDataState>(buildInitialState);
  /**
   * today is set once, from the boot snapshot (localDateString(new Date()) read
   * once per page load), so all actions share the same local calendar date for
   * the session. Not in UserDataState because it must never be stale from a
   * previous session.
   */
  const [today, setToday] = useState<string>("");
  /**
   * Becomes true once the boot snapshot has been applied in render. Components
   * that depend on the final hydrated state (e.g. Today) wait for this before
   * making routing decisions.
   */
  const [hydrated, setHydrated] = useState<boolean>(false);
  /**
   * Whether the set-aside notice shows. Taken once from the boot snapshot and
   * cleared by `dismissSetAsideNotice`; never persisted (see context type).
   */
  const [setAsideNotice, setSetAsideNotice] = useState<boolean>(false);

  // Boot snapshot: null during prerender and hydration (seed state renders),
  // then the client snapshot right after. Applying it here is React's "adjust
  // state while rendering" pattern — own state, conditional, self-terminating
  // because `hydrated` becomes true. `state` stays a real useState so every
  // reducer's `setState(prev => ...)` operates on the true latest state.
  const boot = useSyncExternalStore(subscribeNever, getClientBoot, getServerBoot);
  // Save-refused notice phase. Module-level state, not useState, because
  // `persist()` runs inside a state updater where setting React state is not allowed.
  const saveNoticePhase = useSyncExternalStore(
    subscribeSaveNotice,
    getSaveNoticePhase,
    getServerSaveNoticePhase,
  );
  if (boot !== null && !hydrated) {
    setState(boot.state);
    setToday(boot.today);
    setSetAsideNotice(boot.setAsideNotice);
    setHydrated(true);
  }

  /** Hides the set-aside notice for this page load; writes nothing to storage. */
  function dismissSetAsideNotice(): void {
    setSetAsideNotice(false);
  }

  // ── Write point ────────────────────────────────────────────────────────────

  /**
   * Single write point for all bound reducers. Runs `fn` over the previous
   * state, persists the result, and schedules a re-render.
   */
  function update(fn: (prev: UserDataState) => UserDataState): void {
    setState((prev) => {
      const next = fn(prev);
      if (!persist(next)) reportSaveRefused();
      return next;
    });
  }

  // ── Actions ────────────────────────────────────────────────────────────────
  // The `userActions` table is the only registration of an action; `update` is
  // the commit, so every action is saved because there is no other way to run
  // one. `now` is built inside the thunk, once per call, so `setBuddy` records
  // the moment of the click and `setMediaMinutesToday` the wall-clock date.
  // Rebuilt on every render with NO useMemo/useCallback, on purpose: effects in
  // app/digest/page.tsx, app/look-back/page.tsx and NotificationBanner.tsx list
  // actions as dependencies, and the banner relies on re-running after
  // unrelated writes to notice a digest slot that came due. Stable identities
  // would silently stop that (Assumed Decision 8).
  const actions = bindActions(userActions, update, () => ({ today, now: new Date() }));

  // ── Provider functions ─────────────────────────────────────────────────────
  // loadPersona and resetDemoData stay here rather than becoming reducers
  // because their control flow cannot be expressed as a pure reducer:
  // loadPersona early-returns on an unknown id and must not persist in that
  // case; resetDemoData removes the localStorage key rather than persisting a
  // new blob (concept §2.0). Neither returns "new prev" — they set from scratch.

  /**
   * Replaces all six Stanley-Brown steps' entries. Outside the table on
   * purpose: the open two-tab bug will make it re-read storage and return a
   * value to its caller, which a void bound action cannot express (Assumed
   * Decision 13).
   */
  function setSafetyEntries(entries: string[][]): void {
    update((prev) => ({ ...prev, ...reduceSetSafetyEntries(prev, entries) }));
  }

  /**
   * Loads a demo persona's configuration and seed history into state.
   *
   * For non-new personas: derives startedAt and personalisedAt from the earliest
   * history date, lastOpenedDate from the latest history date, and recomputes
   * welcomeBackDue before writing state. For "per-new" all new fields are reset
   * to their initial defaults.
   *
   * Also replaces the therapist link, sharing switches and homework with the
   * persona's (`sharingFromPersona`); a persona without a therapist loads
   * unlinked, all switches off, no homework.
   *
   * Returns the state it applied, or `null` for an unknown id (in which case
   * nothing was set or persisted), so callers can compute the next route from
   * it synchronously — `setState` cannot hand the new state back.
   *
   * Must be called after mount (today state must be set); "use client" prevents
   * the server path.
   */
  function loadPersona(id: string): UserDataState | null {
    const personas = getPersonas();
    const persona = personas.find((p) => p.id === id);
    if (!persona) return null;

    let log: LogEntry[] = [];
    let checkIns: CheckIn[] = [];

    if (id !== "per-new") {
      const seed = getPersonaSeed(id, today);
      log = seed.log as LogEntry[];
      checkIns = seed.checkIns as CheckIn[];
    }

    let startedAt: string | null = null;
    let personalisedAt: string | null = null;
    let lastOpenedDate: string | null = null;
    let welcomeBackDue = false;
    let personaliseDismissed = false;
    let wakeTime = "08:00";

    if (id !== "per-new") {
      const allDates = checkIns.map((c) => c.date);
      const earliest = allDates.length > 0
        ? [...allDates].sort()[0]
        : today;
      startedAt = earliest;
      personalisedAt = earliest;
      lastOpenedDate = latestDate([...checkIns.map((c) => c.date), ...log.map((e) => e.date)]);
      welcomeBackDue = isWelcomeBackDue(lastOpenedDate, today, WELCOME_BACK_GAP_DAYS);
      personaliseDismissed = true;
      wakeTime = persona.wakeTime;
    }

    // Resolve media seed before setState so day-offset arithmetic uses the same
    // `today` that the main seed uses. Null when the persona has no media history
    // (per-new, per-sam, per-lea, per-ayla); defaults from buildInitialState() apply.
    const mediaSeed = getPersonaMediaSeed(id);
    const mediaMinutesByDate: Record<string, number> = {};
    if (mediaSeed) {
      for (const [offsetStr, minutes] of Object.entries(
        mediaSeed.mediaMinutesByDayOffset,
      )) {
        const offset = parseInt(offsetStr, 10);
        mediaMinutesByDate[addDays(today, offset)] = minutes;
      }
    }

    // Built here and set directly (not via a setState updater) so the applied
    // state can be returned to the caller. Every field except plainVersion is
    // built from buildInitialState() and the seed, never from previous state.
    // plainVersion is read from this render's `state` closure: it is a toggle
    // that cannot change between a render and a click handler it produced on
    // the same page, so it equals what `prev.plainVersion` would have been.
    // Keeping persist() outside an updater also stops React running that side
    // effect twice in development.
    const next: UserDataState = {
      // Spreads plan-slice defaults (activityOverrides, moveUpPutOff) so new
      // slice fields are never undefined when a persona is loaded.
      ...buildInitialState(),
      personaId: id,
      reasonIds: persona.reasonIds,
      templateIds: persona.templateIds,
      valueIds: persona.valueIds,
      log,
      checkIns,
      startedAt,
      personalisedAt,
      personaliseDismissed,
      wakeTime,
      lastOpenedDate,
      welcomeBackDue,
      todayPlan: null,
      // LookBack fields reset to defaults; plainVersion is a UI preference, not
      // persona data, so it is preserved across demo-persona switches.
      comebackGrants: [],
      reward: null,
      rewardsReached: [],
      rewardOfferDismissed: false,
      reviewSeen: { week: null, month: null },
      reviewPreview: false,
      plainVersion: state.plainVersion,
      // Banner records (checkInReminderShownDay, digestBannerShownSlot) are deliberately NOT
      // carried: they come back null from ...buildInitialState(), so a persona switch re-arms
      // both banners. A switched-to persona has not had today's reminder yet; carrying the
      // records would make the switch look like it skipped the notification.
      // Media seed — applied after buildInitialState() so persona-specific values
      // override the empty defaults. Absent when mediaSeed is null; the spread
      // resolves to an empty object and the defaults from buildInitialState() stand.
      ...(mediaSeed
        ? {
            interests: mediaSeed.interests,
            digestTimes: mediaSeed.digestTimes,
            media: {
              estimateMinutes: mediaSeed.estimateMinutes,
              budgetMinutes: mediaSeed.budgetMinutes,
            },
            mediaMinutesByDate,
          }
        : {}),
      // Therapist link, switches and homework. Without this the three fields
      // stay at buildInitialState() defaults and a linked persona loads unlinked.
      ...sharingFromPersona(persona, id, today),
    };
    if (!persist(next)) reportSaveRefused();
    setState(next);
    return next;
  }

  /**
   * Clears localStorage and resets all user state to mount-default values.
   *
   * Does not reset `today` or `hydrated` — both come from the boot snapshot,
   * read once per page load via `useSyncExternalStore` and applied in render
   * while `hydrated` is false, and must not be cleared mid-session. The entry
   * redirect at `/` guards on `hydrated`; resetting it here would re-apply the
   * cached boot snapshot (the pre-reset state) on the next render, because the
   * provider does not unmount on navigation and the snapshot is never re-read.
   * After this call, the store's `startedAt` is null, which
   * causes the entry redirect to send the user to `/welcome`.
   *
   * Returns the fresh state it applied so callers can route on it. Never
   * touches the gate key (`unpause.gate.v1`): resetting demo data does not
   * sign the visitor out of the gate.
   *
   * The kept copy of an unreadable entry (`SET_ASIDE_STORAGE_KEY`) is removed
   * too, in its own try/catch so one failing removal cannot block the other.
   * `setAsideNotice` is left alone: it is page-load state, not stored data.
   */
  function resetDemoData(): UserDataState {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable — continue in-memory.
    }
    try {
      localStorage.removeItem(SET_ASIDE_STORAGE_KEY);
    } catch {
      // Storage unavailable — continue in-memory.
    }
    const next = buildInitialState();
    setState(next);
    return next;
  }

  // ── Context value ──────────────────────────────────────────────────────────

  const value: UserDataContext = {
    hydrated,
    today,
    setAsideNotice,
    dismissSetAsideNotice,
    saveFailedNotice: saveNoticePhase === "shown",
    dismissSaveFailedNotice: dismissSaveNotice,
    ...state,
    // Deliberately overrides the raw stored partial from the spread: no page may
    // read switches that have not been through resolveSharing.
    sharing: resolveSharing(state.sharing),
    ...actions,
    loadPersona,
    resetDemoData,
    setSafetyEntries,
  };

  return <UserDataCtx.Provider value={value}>{children}</UserDataCtx.Provider>;
}

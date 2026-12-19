/**
 * user-actions.ts
 *
 * The one registry of every action the Unpause demo store offers. An action
 * exists only as an entry of `userActions`, and it can only run through
 * `bindActions`, which routes every call through the single `commit` function
 * the provider passes in (the function that applies the updater and persists
 * the result). Basis: before this table, eight look-back actions called a bare
 * `setState` and were never saved; a table plus one binder makes "an action
 * that skips the save" impossible to write without editing this file.
 *
 * Pure TypeScript: no `"use client"`, no React, no browser API, no clock. All
 * time comes from the `ActionCtx` that `bindActions` builds once per call, so
 * `tests/user-actions.test.ts` can import this module in Vitest's node
 * environment (profile Testing row: only pure store modules are unit-tested).
 *
 * Import rules: this file imports the slices, `./store-state` (type only) and
 * two domain modules. It must never import `./user-store`, because
 * `user-store.tsx` imports this file (an import cycle), and no slice may
 * import it.
 *
 * Not in the table, on purpose: `setSafetyEntries` (it re-reads storage,
 * merges outside the updater and returns a value to its caller, which a
 * void action over an updater cannot express), `loadPersona`, `resetDemoData`,
 * `setAsideNotice` and `dismissSetAsideNotice` stay provider functions.
 */

import type { UserDataState } from "./store-state";
import { coreReducers } from "./core-slice";
import { planReducers } from "./plan-slice";
import * as lookBack from "./look-back-slice";
import * as digest from "./digest-slice";
import * as banner from "./banner-slice";
import * as buddy from "./buddy-slice";
import * as safety from "./safety-slice";
import * as sharing from "./sharing-slice";
import { localDateString } from "@/lib/domain/day";
import type { EnergyLevel } from "@/lib/domain/types";

// ─── Public types ─────────────────────────────────────────────────────────────

/**
 * What an action may know besides the state: the session's start date
 * (`today`, fixed for the page load) and the moment of the call (`now`).
 * Built by `makeCtx()` once per action call, outside the updater.
 */
export type ActionCtx = { today: string; now: Date };

/** One table entry: a pure function from the previous whole state to the next. */
export type ActionEntry = (prev: UserDataState, ctx: ActionCtx, ...args: any[]) => UserDataState;

/** Shape every action table must satisfy. Used with `satisfies`, never as an annotation. */
export type ActionTable = Record<string, ActionEntry>;

/** Applies one updater to the state and persists the result; supplied by the provider. */
export type Commit = (fn: (prev: UserDataState) => UserDataState) => void;

// ─── Session reducers (core and plan slices) ──────────────────────────────────

/**
 * Reducers in the `(prev, { today }, ...args)` shape of `coreReducers` and
 * `planReducers`. `prev` is `UserDataState` rather than `any` because every
 * slice state type is a supertype of it: a reducer over `CoreState` satisfies
 * this, a reducer over an unrelated type does not. A reducer whose second
 * parameter is not `{ today }`-compatible is rejected here, so the silent
 * `() => void` branch of the provider's old `Bound<R>` cannot come back.
 */
type SessionReducers = Record<
  string,
  (prev: UserDataState, ctx: { today: string }, ...args: any[]) => object
>;

/**
 * The caller-facing arguments of a session reducer. The `[]` fallback is the
 * one deliberate place a reducer with fewer parameters is allowed: reducers
 * that declare only `prev` (`clearTodayPlan`, `dismissPersonalise`,
 * `acknowledgeWelcomeBack`) become actions that take no arguments.
 */
type SessionArgs<F> = F extends (...args: infer P) => any
  ? P extends [any, any, ...infer A]
    ? A
    : []
  : never;

type SessionActions<R extends SessionReducers> = {
  [K in keyof R]: (prev: UserDataState, ctx: ActionCtx, ...args: SessionArgs<R[K]>) => UserDataState;
};

/**
 * Turns `(prev, { today }, ...args)` reducers into table entries that merge
 * the reducer's result over the whole previous state. Each reducer is called
 * as a plain function (the core reducers do not use `this`), exactly as the
 * provider's old `bind` did.
 */
export function fromSessionReducers<R extends SessionReducers>(reducers: R): SessionActions<R> {
  const out: Record<string, ActionEntry> = {};
  for (const key of Object.keys(reducers)) {
    const r = reducers[key];
    out[key] = (prev, ctx, ...args) => ({ ...prev, ...r(prev, { today: ctx.today }, ...args) });
  }
  return out as unknown as SessionActions<R>;
}

// ─── Slice-direct entries ─────────────────────────────────────────────────────

/**
 * The arguments of a slice reducer after its state parameter. Typing an entry
 * with it means a slice that changes an argument type changes the action's
 * type with no edit here.
 */
type Rest<F> = F extends (state: any, ...args: infer A) => any ? A : never;

// ─── The table ────────────────────────────────────────────────────────────────

/**
 * Every action of the demo store, 41 in all. Later keys override earlier ones,
 * which is how the explicit `startDay` replaces the generic core entry.
 * Declared with `satisfies`, never `: ActionTable`, so each entry keeps its
 * exact argument types instead of widening to `any[]`.
 */
export const userActions = {
  // Core actions
  ...fromSessionReducers(coreReducers),
  // Plan actions
  ...fromSessionReducers(planReducers),

  /**
   * Records the check-in and builds today's plan. Overrides the generic core
   * entry, which would pass only `{ today }`: `startDay` also needs the
   * current shared activities and homework to prune past items and plan
   * today's, and writes both pruned lists back. Both lists are read from
   * `prev`, so `ActionCtx` needs no extra field.
   */
  startDay: (prev: UserDataState, ctx: ActionCtx, energy: EnergyLevel): UserDataState => ({
    ...prev,
    ...coreReducers.startDay(
      prev,
      { today: ctx.today, sharedActivities: prev.sharedActivities, homework: prev.homework },
      energy,
    ),
  }),

  // Look-back actions. They keep their caller-supplied `today` argument (part
  // of the public signature) and ignore `ctx`.
  grantComebackBonus: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.grantComebackBonus>): UserDataState =>
    ({ ...prev, ...lookBack.grantComebackBonus(prev, ...args) }),
  setReward: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.setReward>): UserDataState =>
    ({ ...prev, ...lookBack.setReward(prev, ...args) }),
  removeReward: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.removeReward>): UserDataState =>
    ({ ...prev, ...lookBack.removeReward(prev, ...args) }),
  markRewardReached: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.markRewardReached>): UserDataState =>
    ({ ...prev, ...lookBack.markRewardReached(prev, ...args) }),
  dismissRewardOffer: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.dismissRewardOffer>): UserDataState =>
    ({ ...prev, ...lookBack.dismissRewardOffer(prev, ...args) }),
  markReviewSeen: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.markReviewSeen>): UserDataState =>
    ({ ...prev, ...lookBack.markReviewSeen(prev, ...args) }),
  setReviewPreview: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.setReviewPreview>): UserDataState =>
    ({ ...prev, ...lookBack.setReviewPreview(prev, ...args) }),
  setPlainVersion: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof lookBack.setPlainVersion>): UserDataState =>
    ({ ...prev, ...lookBack.setPlainVersion(prev, ...args) }),

  // Digest and media actions. The action names are the context's names; they
  // drop the `reduce` prefix of the reducer names.
  setInterests: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof digest.reduceSetInterests>): UserDataState =>
    ({ ...prev, ...digest.reduceSetInterests(prev, ...args) }),
  setDigestTimes: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof digest.reduceSetDigestTimes>): UserDataState =>
    ({ ...prev, ...digest.reduceSetDigestTimes(prev, ...args) }),
  markDigestSeen: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof digest.reduceMarkDigestSeen>): UserDataState =>
    ({ ...prev, ...digest.reduceMarkDigestSeen(prev, ...args) }),
  setMediaEstimate: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof digest.reduceSetMediaEstimate>): UserDataState =>
    ({ ...prev, ...digest.reduceSetMediaEstimate(prev, ...args) }),
  setMediaBudget: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof digest.reduceSetMediaBudget>): UserDataState =>
    ({ ...prev, ...digest.reduceSetMediaBudget(prev, ...args) }),
  /**
   * Stores the minutes under the calendar day of the call (`ctx.now`), not
   * under `ctx.today`: `ctx.today` is the session's start date, and a session
   * that crosses midnight must record minutes under the new day, as the
   * provider's `localDateString(new Date())` did.
   */
  setMediaMinutesToday: (prev: UserDataState, ctx: ActionCtx, minutes: number): UserDataState =>
    ({ ...prev, ...digest.reduceSetMediaMinutesToday(prev, localDateString(ctx.now), minutes) }),

  // Banner actions
  /**
   * Records that the check-in reminder has had its moment on `day`. Persists immediately.
   * Call it at the moment the banner is displayed, or at the moment it is silenced because the
   * welcome-back screen already spoke today, from an effect and never from render.
   */
  markCheckInReminderShown: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof banner.reduceMarkCheckInReminderShown>): UserDataState =>
    ({ ...prev, ...banner.reduceMarkCheckInReminderShown(prev, ...args) }),
  /**
   * Records that the digest banner was shown for `slotKey`. Persists immediately. Does not mark
   * the digest seen. Call it at the moment the banner is displayed, from an effect and never from
   * render.
   */
  markDigestBannerShown: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof banner.reduceMarkDigestBannerShown>): UserDataState =>
    ({ ...prev, ...banner.reduceMarkDigestBannerShown(prev, ...args) }),

  // Buddy actions (reducers from buddy-slice.ts)
  /** Records a buddy agreement. `agreedAt` is generated internally from `ctx.now`. */
  setBuddy: (prev: UserDataState, ctx: ActionCtx, name: Parameters<typeof buddy.setBuddy>[1]): UserDataState =>
    ({ ...prev, ...buddy.setBuddy(prev, name, ctx.now.toISOString()) }),
  /** Removes the buddy and clears all shared activities atomically. */
  removeBuddy: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof buddy.removeBuddy>): UserDataState =>
    ({ ...prev, ...buddy.removeBuddy(prev, ...args) }),
  /** Appends a shared activity item. Caller must supply a stable `id`. */
  addSharedActivity: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof buddy.addSharedActivity>): UserDataState =>
    ({ ...prev, ...buddy.addSharedActivity(prev, ...args) }),
  /** Removes the shared activity with the given `id`. No-op if id is absent. */
  removeSharedActivity: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof buddy.removeSharedActivity>): UserDataState =>
    ({ ...prev, ...buddy.removeSharedActivity(prev, ...args) }),
  /** Sets buddyOfferDismissed permanently. No reset path (anti-nagging rule). */
  dismissBuddyOffer: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof buddy.dismissBuddyOffer>): UserDataState =>
    ({ ...prev, ...buddy.dismissBuddyOffer(prev, ...args) }),

  // Safety-plan actions (reducers from safety-slice.ts). `setSafetyEntries`
  // is deliberately absent; see the module doc.
  /** Hides the safety-plan setup card for the week starting `mondayDate` (YYYY-MM-DD) only. */
  dismissSafetySetup: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof safety.dismissSafetySetup>): UserDataState =>
    ({ ...prev, ...safety.dismissSafetySetup(prev, ...args) }),

  // Sharing actions (reducers from sharing-slice.ts)
  /**
   * Links a therapist; supplies `linkedOn` as `today`. A blank name is a no-op.
   * `initialSharing` carries the linking step's choices; omitted, all switches are off.
   */
  linkTherapist: (
    prev: UserDataState,
    ctx: ActionCtx,
    name: Parameters<typeof sharing.linkTherapist>[1],
    initialSharing?: Parameters<typeof sharing.linkTherapist>[3],
  ): UserDataState => ({ ...prev, ...sharing.linkTherapist(prev, name, ctx.today, initialSharing) }),
  /** Turns one share type on or off. No-op while no therapist is linked. */
  setShareSwitch: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof sharing.setShareSwitch>): UserDataState =>
    ({ ...prev, ...sharing.setShareSwitch(prev, ...args) }),
  /** Unlinks the therapist, turns every switch off and drops all homework at once. */
  unlinkTherapist: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof sharing.unlinkTherapist>): UserDataState =>
    ({ ...prev, ...sharing.unlinkTherapist(prev, ...args) }),
  /** Removes one homework item by id. No-op if the id is absent. */
  removeHomework: (prev: UserDataState, _ctx: ActionCtx, ...args: Rest<typeof sharing.removeHomework>): UserDataState =>
    ({ ...prev, ...sharing.removeHomework(prev, ...args) }),
} satisfies ActionTable;

// ─── Binding ──────────────────────────────────────────────────────────────────

/**
 * The caller-facing action of each table entry: `prev` and `ctx` stripped,
 * returning void. The `never` branch is unreachable for a table that
 * satisfies `ActionTable`; it is `never` and not `() => void` on purpose, so a
 * misshaped entry becomes an uncallable member and a compile error at its
 * first use instead of an action that silently drops its arguments.
 */
export type BoundActions<T extends ActionTable> = {
  [K in keyof T]: T[K] extends (prev: any, ctx: any, ...args: infer A) => any ? (...args: A) => void : never;
};

/**
 * Turns every entry of `table` into a void action that runs through `commit`.
 *
 * `makeCtx()` runs once per call and outside the updater: React may run an
 * updater twice in StrictMode, or later than the call, and an updater that
 * built its own context would see two different `now` values for one user
 * action. Pure: holds nothing between calls.
 */
export function bindActions<T extends ActionTable>(
  table: T,
  commit: Commit,
  makeCtx: () => ActionCtx,
): BoundActions<T> {
  const bound: Record<string, (...args: unknown[]) => void> = {};
  for (const key of Object.keys(table)) {
    const entry = table[key];
    bound[key] = (...args: unknown[]) => {
      const ctx = makeCtx();
      commit((prev) => entry(prev, ctx, ...args));
    };
  }
  return bound as unknown as BoundActions<T>;
}

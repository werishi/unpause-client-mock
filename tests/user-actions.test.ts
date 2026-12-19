/**
 * user-actions.test.ts — unit tests for lib/store/user-actions.ts.
 *
 * Makes the action table's guarantees executable: every action runs through
 * `commit` exactly once (so it is saved), every entry returns a whole state
 * and never mutates its input, the eight look-back actions that used to call a
 * bare `setState` (and were never saved) change their field, and the entries
 * that read the context take the date from the right source.
 *
 * TODAY and NOW are fixed. NOW uses the local Date constructor so that
 * `localDateString(NOW)` is "2026-12-19" in any timezone.
 */
import { describe, it, expect } from 'vitest'
import {
  userActions,
  bindActions,
  type ActionCtx,
  type Commit,
} from '@/lib/store/user-actions'
import { buildInitialState, type UserDataState } from '@/lib/store/store-state'
import { coreReducers } from '@/lib/store/core-slice'
import type { SharedActivityItem } from '@/lib/store/buddy-slice'
import type { HomeworkItem } from '@/lib/store/sharing-slice'
import { localDateString } from '@/lib/domain/day'
import { SHARED_ACTIVITY_IDS } from '@/lib/domain/buddy'

const TODAY = '2026-12-19'
const NOW = new Date(2026, 11, 19, 9, 30)
const CTX: ActionCtx = { today: TODAY, now: NOW }

type Actions = typeof userActions
type Name = keyof Actions

/**
 * One argument row per action. The mapped type makes a new action without a
 * row, or a changed argument type, a compile error in this file (the build
 * type-checks tests/). The runtime key check below keeps the guard if the
 * type is ever loosened.
 */
const ARGS: {
  [K in Name]: Actions[K] extends (p: any, c: any, ...a: infer A) => any ? A : never
} = {
  recordActivity: [{ id: 'l1', activityId: 'a1', templateId: 't1', date: TODAY, outcome: 'done' }],
  recordCheckIn: ['medium'],
  startDay: ['medium'],
  clearTodayPlan: [],
  setReasons: [['r1']],
  setValues: [['v1']],
  setTemplates: [['t1']],
  setWakeTime: ['07:30'],
  markStarted: [],
  markPersonalised: [],
  dismissPersonalise: [],
  acknowledgeWelcomeBack: [],
  setActivityOverride: ['a1', { cue: 'after tea' }],
  clearActivityOverride: ['a1'],
  putOffMoveUp: ['t1'],
  grantComebackBonus: [TODAY],
  setReward: ['Tea with a friend', 5, TODAY],
  removeReward: [],
  markRewardReached: [TODAY],
  dismissRewardOffer: [],
  markReviewSeen: ['week', '2026-12-14'],
  setReviewPreview: [true],
  setPlainVersion: [true],
  setInterests: [['sleep']],
  setDigestTimes: [['08:00']],
  markDigestSeen: ['2026-12-19_08:00'],
  setMediaEstimate: [60],
  setMediaBudget: [45],
  setMediaMinutesToday: [30],
  markCheckInReminderShown: [TODAY],
  markDigestBannerShown: ['2026-12-19_08:00'],
  setBuddy: ['Sam'],
  removeBuddy: [],
  addSharedActivity: [{ id: 's1', activityId: 'a1', date: TODAY }],
  removeSharedActivity: ['s1'],
  dismissBuddyOffer: [],
  dismissSafetySetup: ['2026-12-14'],
  linkTherapist: ['Dr. Rowan'],
  setShareSwitch: ['activityLog', true],
  unlinkTherapist: [],
  removeHomework: ['h1'],
}

const NAMES = Object.keys(ARGS) as Name[]

type LooseEntry = (prev: UserDataState, ctx: ActionCtx, ...args: unknown[]) => UserDataState

/** Calls one table entry with its fixture row; the cast is needed because `name` is a union. */
function runEntry(name: Name, prev: UserDataState, ctx: ActionCtx = CTX): UserDataState {
  return (userActions[name] as LooseEntry)(prev, ctx, ...ARGS[name])
}

/**
 * The seed state for one entry. `startDay` plans from the chosen templates, and
 * every startDay test in tests/user-store.test.ts seeds 'tpl-starter', so this
 * entry gets one rather than relying on the planner tolerating none.
 */
function seedFor(name: Name): UserDataState {
  const state = buildInitialState()
  return name === 'startDay' ? { ...state, templateIds: ['tpl-starter'] } : state
}

describe('action table', () => {
  it('has exactly one fixture row per action (41 actions)', () => {
    expect(Object.keys(ARGS).sort()).toEqual(Object.keys(userActions).sort())
    expect(Object.keys(userActions)).toHaveLength(41)
  })

  it('leaves out the provider functions', () => {
    for (const name of ['setSafetyEntries', 'loadPersona', 'resetDemoData', 'setAsideNotice', 'dismissSetAsideNotice']) {
      expect(Object.keys(userActions)).not.toContain(name)
    }
  })
})

describe('every action saves', () => {
  it.each(NAMES)('%s commits exactly one updater and builds its context once', (name) => {
    const updaters: Array<(prev: UserDataState) => UserDataState> = []
    const commit: Commit = (fn) => {
      updaters.push(fn)
    }
    let ctxCalls = 0
    const makeCtx = (): ActionCtx => {
      ctxCalls += 1
      return { today: TODAY, now: NOW }
    }
    const bound = bindActions(userActions, commit, makeCtx)

    ;(bound[name] as (...args: unknown[]) => void)(...ARGS[name])

    expect(updaters).toHaveLength(1)
    expect(ctxCalls).toBe(1)

    // React may run an updater twice (StrictMode); the context must not be rebuilt inside it.
    updaters[0](seedFor(name))
    updaters[0](seedFor(name))
    expect(ctxCalls).toBe(1)
  })
})

describe('every entry returns a whole state', () => {
  const initialKeys = Object.keys(buildInitialState()).sort()

  it.each(NAMES)('%s returns every state field and does not mutate prev', (name) => {
    const prev = seedFor(name)
    const before = JSON.parse(JSON.stringify(prev))
    const next = runEntry(name, prev)
    expect(Object.keys(next).sort()).toEqual(initialKeys)
    expect(prev).toEqual(before)
  })
})

describe('look-back actions (the eight that were never saved)', () => {
  const withReward = (): UserDataState => ({
    ...buildInitialState(),
    reward: { text: 'Tea with a friend', at: 5, setOn: '2026-12-01' },
  })

  it('grantComebackBonus adds today to comebackGrants', () => {
    const next = userActions.grantComebackBonus(buildInitialState(), CTX, TODAY)
    expect(next.comebackGrants).toEqual([TODAY])
  })

  it('setReward stores text, points and the given date', () => {
    const next = userActions.setReward(buildInitialState(), CTX, 'Tea with a friend', 5, TODAY)
    expect(next.reward).toEqual({ text: 'Tea with a friend', at: 5, setOn: TODAY })
  })

  it('removeReward clears the reward', () => {
    const next = userActions.removeReward(withReward(), CTX)
    expect(next.reward).toBeNull()
  })

  it('markRewardReached moves the reward into rewardsReached', () => {
    const next = userActions.markRewardReached(withReward(), CTX, TODAY)
    expect(next.reward).toBeNull()
    expect(next.rewardsReached).toEqual([{ text: 'Tea with a friend', at: 5, reachedOn: TODAY }])
  })

  it('dismissRewardOffer sets rewardOfferDismissed', () => {
    const next = userActions.dismissRewardOffer(buildInitialState(), CTX)
    expect(next.rewardOfferDismissed).toBe(true)
  })

  it('markReviewSeen("week") records the week key', () => {
    const next = userActions.markReviewSeen(buildInitialState(), CTX, 'week', '2026-W51')
    expect(next.reviewSeen.week).toBe('2026-W51')
  })

  it('setReviewPreview sets reviewPreview', () => {
    const next = userActions.setReviewPreview(buildInitialState(), CTX, true)
    expect(next.reviewPreview).toBe(true)
  })

  it('setPlainVersion sets plainVersion', () => {
    const next = userActions.setPlainVersion(buildInitialState(), CTX, true)
    expect(next.plainVersion).toBe(true)
  })
})

describe('entries that read the context', () => {
  it('recordCheckIn receives ctx.today through fromSessionReducers', () => {
    const next = userActions.recordCheckIn(buildInitialState(), CTX, 'medium')
    expect(next.checkIns).toEqual([{ date: TODAY, energy: 'medium' }])
  })

  it('setBuddy stamps agreedAt from ctx.now', () => {
    const next = userActions.setBuddy(buildInitialState(), CTX, 'Sam')
    expect(next.buddy).toEqual({ name: 'Sam', agreedAt: NOW.toISOString() })
  })

  it('setMediaMinutesToday stores under the calendar day of ctx.now, not ctx.today', () => {
    const sessionStart = '2026-12-18'
    const next = userActions.setMediaMinutesToday(buildInitialState(), { today: sessionStart, now: NOW }, 30)
    expect(next.mediaMinutesByDate).toEqual({ [localDateString(NOW)]: 30 })
    expect(next.mediaMinutesByDate[sessionStart]).toBeUndefined()
  })

  it('linkTherapist dates the link with ctx.today', () => {
    const next = userActions.linkTherapist(buildInitialState(), CTX, 'Dr. Rowan')
    expect(next.therapist).toEqual({ name: 'Dr. Rowan', linkedOn: TODAY })
  })

  it('startDay passes the state\'s shared activities and homework to the core reducer', () => {
    const activityId = SHARED_ACTIVITY_IDS[0] // a catalogue id getActivities() contains
    const sharedActivities: SharedActivityItem[] = [
      { id: 'sha-past', activityId, date: '2026-12-18' },
      { id: 'sha-today', activityId, date: TODAY },
    ]
    const homework: HomeworkItem[] = [
      { homeworkId: 'hw-past', activityId, date: '2026-12-18' },
      { homeworkId: 'hw-today', activityId, date: TODAY },
    ]
    const prev: UserDataState = {
      ...buildInitialState(),
      templateIds: ['tpl-starter'],
      sharedActivities,
      homework,
    }
    const next = userActions.startDay(prev, CTX, 'medium')
    const direct = coreReducers.startDay(prev, { today: TODAY, sharedActivities, homework }, 'medium')
    expect(next.todayPlan).not.toBeNull()
    expect(next.sharedActivities).toEqual(direct.sharedActivities)
    expect(next.homework).toEqual(direct.homework)
    expect(next.sharedActivities.map((a) => a.id)).toEqual(['sha-today'])
  })
})

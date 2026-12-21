import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  dismissSaveNotice,
  getSaveNoticePhase,
  getServerSaveNoticePhase,
  nextSaveNoticePhase,
  reportSaveRefused,
  resetSaveNotice,
  subscribeSaveNotice,
} from '@/lib/store/save-notice-store'

// ─── save-notice store ───────────────────────────────────────────────────────
//
// The rule under test: tell the person once per page load that a save was refused, and never nag.
// Listeners are notified in a microtask, so every listener assertion awaits `Promise.resolve()`
// first. `resetSaveNotice()` puts the module-level phase back to `idle` between tests.

describe('nextSaveNoticePhase', () => {
  it('idle + save-refused is shown', () => {
    expect(nextSaveNoticePhase('idle', 'save-refused')).toBe('shown')
  })

  it('shown + save-refused stays shown', () => {
    expect(nextSaveNoticePhase('shown', 'save-refused')).toBe('shown')
  })

  it('dismissed + save-refused stays dismissed (no repeat)', () => {
    expect(nextSaveNoticePhase('dismissed', 'save-refused')).toBe('dismissed')
  })

  it('shown + dismissed is dismissed', () => {
    expect(nextSaveNoticePhase('shown', 'dismissed')).toBe('dismissed')
  })

  it('idle + dismissed stays idle', () => {
    expect(nextSaveNoticePhase('idle', 'dismissed')).toBe('idle')
  })

  it('dismissed + dismissed stays dismissed', () => {
    expect(nextSaveNoticePhase('dismissed', 'dismissed')).toBe('dismissed')
  })
})

describe('save-notice store', () => {
  beforeEach(() => {
    resetSaveNotice()
  })

  it('reportSaveRefused makes the phase shown synchronously', () => {
    expect(getSaveNoticePhase()).toBe('idle')
    reportSaveRefused()
    expect(getSaveNoticePhase()).toBe('shown')
  })

  it('notifies once, in a microtask, when two refusals follow each other', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSaveNotice(listener)
    reportSaveRefused()
    reportSaveRefused()
    expect(listener).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('after dismissal a further refusal leaves the phase dismissed and notifies no one', async () => {
    reportSaveRefused()
    dismissSaveNotice()
    expect(getSaveNoticePhase()).toBe('dismissed')
    await Promise.resolve()
    const listener = vi.fn()
    const unsubscribe = subscribeSaveNotice(listener)
    reportSaveRefused()
    await Promise.resolve()
    expect(getSaveNoticePhase()).toBe('dismissed')
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('does not call an unsubscribed listener', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeSaveNotice(listener)
    unsubscribe()
    reportSaveRefused()
    await Promise.resolve()
    expect(listener).not.toHaveBeenCalled()
  })

  it('server snapshot is idle', () => {
    reportSaveRefused()
    expect(getServerSaveNoticePhase()).toBe('idle')
  })
})

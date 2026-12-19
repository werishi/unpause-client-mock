/**
 * ui-classes.test.ts - pins every shared class string in lib/ui-classes.ts to the literal it
 * replaced.
 *
 * Nothing in tests/ renders a component (no jsdom), so a respelled, sorted or tidied Tailwind class
 * in a focus indicator or a standard button would pass the build and change what users see. Each
 * expected string below is written out in full, copied from the declaring source file it came from,
 * and never built from the module under test: a test that derives its expectation from the values
 * it checks can never fail.
 *
 * A ticket that changes appearance edits this file on purpose, in the same change as the module.
 *
 * Environment: Vitest node (no DOM, no browser globals needed).
 */
import { describe, it, expect } from 'vitest'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FOCUS_OUTLINE, FOCUS_OUTLINE_INSET, FOCUS_RING } from '../lib/ui-classes'

describe('shared UI class strings', () => {
  it('FOCUS_OUTLINE is the outside outline from app/today/page.tsx', () => {
    expect(FOCUS_OUTLINE).toBe(
      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400',
    )
  })

  it('FOCUS_OUTLINE_INSET is the inset outline from app/imprint/page.tsx', () => {
    expect(FOCUS_OUTLINE_INSET).toBe(
      'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400',
    )
  })

  it('FOCUS_RING is the indigo ring from components/LoginPicker.tsx', () => {
    expect(FOCUS_RING).toBe(
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-gray-900',
    )
  })

  it('BUTTON_PRIMARY is the filled button from app/today/page.tsx', () => {
    expect(BUTTON_PRIMARY).toBe(
      'inline-flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400',
    )
  })

  it('BUTTON_SECONDARY is the bordered button from app/today/page.tsx', () => {
    expect(BUTTON_SECONDARY).toBe(
      'inline-flex min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400',
    )
  })

  it('both buttons end with the outside outline focus indicator', () => {
    expect(BUTTON_PRIMARY.endsWith(FOCUS_OUTLINE)).toBe(true)
    expect(BUTTON_SECONDARY.endsWith(FOCUS_OUTLINE)).toBe(true)
  })

  it('the three focus indicators are pairwise different', () => {
    expect(new Set([FOCUS_OUTLINE, FOCUS_OUTLINE_INSET, FOCUS_RING]).size).toBe(3)
  })
})

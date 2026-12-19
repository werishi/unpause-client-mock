/**
 * ci-action-pins.test.ts — guard for the action references in .github/workflows/ci.yml.
 *
 * The CI workflow publishes the site, so every third-party action it runs must be pinned to a full
 * 40-character commit SHA with a trailing `# vX.Y.Z` comment naming the release (Dependabot reads
 * that comment to propose updates). A floating major tag such as `@v4` lets the action's owner
 * change the code our publish job runs without any change in this repository. Reverting a pin does
 * not fail the build, so this file reads the workflow as text and checks each `uses:` line.
 *
 * A line regex is used instead of a YAML parser because only one line shape matters and this
 * repository adds no dependencies. A local action (`./…`) is accepted, because it is pinned by this
 * repository's own history. When no `uses:` line is found at all the guard reports a problem, so a
 * renamed or split workflow is noticed rather than passing silently.
 *
 * Environment: Vitest node (no DOM, no browser globals needed).
 */
import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'

// process.cwd() is the repo root under `npm run test` (vitest.config.ts sets no root).
const ROOT = process.cwd()
const workflowSrc = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')

const USES_LINE = /^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/
const PINNED_REF = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[0-9a-f]{40}$/
const VERSION_COMMENT = /^# v\S/

function isAcceptableUsesLine(line: string): boolean {
  const match = USES_LINE.exec(line)
  if (!match) {
    return false
  }
  const ref = match[1] ?? ''
  const remainder = (match[2] ?? '').trim()
  if (ref.startsWith('./')) {
    return true
  }
  return PINNED_REF.test(ref) && VERSION_COMMENT.test(remainder)
}

function auditWorkflow(text: string): string[] {
  const problems: string[] = []
  let usesLines = 0
  text.split(/\r?\n/).forEach((line, index) => {
    if (!USES_LINE.test(line)) {
      return
    }
    usesLines++
    if (!isAcceptableUsesLine(line)) {
      problems.push(`line ${index + 1} is not pinned to a full SHA with a # v comment: ${line.trim()}`)
    }
  })
  if (usesLines === 0) {
    problems.push('no uses: line found')
  }
  return problems
}

const SHA40 = 'a'.repeat(40)

describe('ci action pins', () => {
  it('pins every action in the real ci.yml to a full SHA with a version comment', () => {
    expect(auditWorkflow(workflowSrc)).toEqual([])
  })

  it('accepts a full lower-case SHA followed by a version comment', () => {
    expect(auditWorkflow(`      - uses: actions/checkout@${SHA40} # v4.2.2`)).toEqual([])
  })

  it('rejects a floating major tag', () => {
    expect(auditWorkflow('      - uses: actions/checkout@v4').length).toBeGreaterThan(0)
  })

  it('rejects a short SHA even with a version comment', () => {
    expect(auditWorkflow('      - uses: actions/checkout@abcdef1 # v4').length).toBeGreaterThan(0)
  })

  it('rejects a full SHA without a version comment', () => {
    expect(auditWorkflow(`      - uses: actions/checkout@${SHA40}`).length).toBeGreaterThan(0)
  })

  it('rejects an upper-case SHA', () => {
    const upper = 'A'.repeat(40)
    expect(auditWorkflow(`      - uses: actions/checkout@${upper} # v4.2.2`).length).toBeGreaterThan(0)
  })

  it('reports a problem when the text has no uses: line at all', () => {
    expect(auditWorkflow('      - run: npm test')).toEqual(['no uses: line found'])
  })

  it('handles CRLF line endings', () => {
    const text = `steps:\r\n      - uses: actions/checkout@${SHA40} # v4.2.2\r\n      - run: npm test\r\n`
    expect(auditWorkflow(text)).toEqual([])
  })

  it('accepts a local action reference', () => {
    expect(isAcceptableUsesLine('      - uses: ./.github/actions/setup')).toBe(true)
  })
})

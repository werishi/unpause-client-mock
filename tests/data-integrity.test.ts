/**
 * Data integrity tests — verify seed JSON files are internally consistent before
 * any user interaction. Data-authoring errors (typo FK, missing rank-1 row, banned
 * word) are caught here rather than at runtime where they surface as a blank UI
 * section or undefined activity. Read-only: no file system API, no mocks.
 */
import { describe, it, expect } from 'vitest'
import { BANNED_WORDS } from './banned-words'
import activities from '../data/activities.json'
import templates from '../data/templates.json'
import templateItems from '../data/template-items.json'
import reasonTemplates from '../data/reason-templates.json'
import reasons from '../data/reasons.json'
import values from '../data/values.json'
import sources from '../data/sources.json'
import personas from '../data/personas.json'
import personaCheckins from '../data/persona-checkins.json'
import personaLog from '../data/persona-log.json'
import digestItems from '../data/digest-items.json'
import { getCharacterCards } from '../lib/repo/persona-repo'
import { personaFirstName } from '../lib/domain/persona-name'

// ─── ID sets (derived once at module level) ───────────────────────────────────

const activityIds = new Set((activities as any[]).map((a) => a.id))
const templateIds = new Set((templates as any[]).map((t) => t.id))
const reasonIds = new Set((reasons as any[]).map((r) => r.id))
const valueIds = new Set((values as any[]).map((v) => v.id))
const sourceIds = new Set((sources as any[]).map((s) => s.id))
const personaIds = new Set((personas as any[]).map((p) => p.id))

// ─── Evidence source link form (offline) ──────────────────────────────────────

// DOI_URL: registrant `10.` + 4–9 digits with optional sub-registrants, a suffix of printable non-space ASCII, no trailing `.`, `,` or `;`. PUBMED_URL: PubMed host, numeric id, trailing slash.
const DOI_URL = /^https:\/\/doi\.org\/10\.\d{4,9}(?:\.\d+)*\/[\x21-\x7E]+(?<![.,;])$/
const PUBMED_URL = /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/[1-9]\d{0,8}\/$/

const rowLabel = (row: any, index: number) => (typeof row?.id === 'string' ? row.id : `#${index}`)

function urlProblems(rows: any[]): string[] {
  const problems: string[] = []
  rows.forEach((row, index) => {
    const label = rowLabel(row, index)
    if (typeof row?.url !== 'string') {
      problems.push(`${label}: url is missing or not a string`)
    } else if (!DOI_URL.test(row.url) && !PUBMED_URL.test(row.url)) {
      problems.push(
        `${label}: url ${JSON.stringify(row.url)} is neither a https://doi.org/10.… link nor a https://pubmed.ncbi.nlm.nih.gov/{number}/ link`
      )
    }
  })
  return problems
}

function citationProblems(rows: any[]): string[] {
  const problems: string[] = []
  rows.forEach((row, index) => {
    if (typeof row?.citation !== 'string' || row.citation.trim() === '') {
      problems.push(`${rowLabel(row, index)}: citation is missing, not a string or blank`)
    }
  })
  return problems
}

function uniquenessProblems(rows: any[]): string[] {
  const problems: string[] = []
  const firstById = new Map<string, string>()
  const firstByUrl = new Map<string, string>()
  rows.forEach((row, index) => {
    const label = rowLabel(row, index)
    if (typeof row?.id === 'string') {
      const firstLabel = firstById.get(row.id)
      if (firstLabel !== undefined) problems.push(`${label}: duplicate id (first used by ${firstLabel})`)
      else firstById.set(row.id, label)
    }
    if (typeof row?.url === 'string') {
      const key = row.url.toLowerCase()
      const firstLabel = firstByUrl.get(key)
      if (firstLabel !== undefined) {
        problems.push(`${label}: url repeats the link of ${firstLabel} (compared case-insensitively)`)
      } else {
        firstByUrl.set(key, label)
      }
    }
  })
  return problems
}

// ─── FK tests ─────────────────────────────────────────────────────────────────

describe('data integrity', () => {
  it('template-items FK: every activityId resolves', () => {
    for (const row of templateItems as any[]) {
      expect(
        activityIds.has(row.activityId),
        `template-item ${row.id}: activityId '${row.activityId}' not found in activities`
      ).toBe(true)
    }
  })

  it('template-items FK: every templateId resolves', () => {
    for (const row of templateItems as any[]) {
      expect(
        templateIds.has(row.templateId),
        `template-item ${row.id}: templateId '${row.templateId}' not found in templates`
      ).toBe(true)
    }
  })

  it('reason-templates FK: every reasonId resolves', () => {
    for (const row of reasonTemplates as any[]) {
      expect(
        reasonIds.has(row.reasonId),
        `reason-templates row: reasonId '${row.reasonId}' not found in reasons`
      ).toBe(true)
    }
  })

  it('reason-templates FK: every templateId resolves', () => {
    for (const row of reasonTemplates as any[]) {
      expect(
        templateIds.has(row.templateId),
        `reason-templates row: templateId '${row.templateId}' not found in templates`
      ).toBe(true)
    }
  })

  it('activities FK: every sourceId resolves', () => {
    for (const row of activities as any[]) {
      for (const id of row.sourceIds ?? []) {
        expect(sourceIds.has(id), `activity ${row.id}: sourceId '${id}' not found`).toBe(true)
      }
    }
  })

  it('activities FK: every valueId resolves', () => {
    for (const row of activities as any[]) {
      for (const id of row.valueIds ?? []) {
        expect(valueIds.has(id), `activity ${row.id}: valueId '${id}' not found`).toBe(true)
      }
    }
  })

  it('templates FK: every sourceId resolves', () => {
    for (const row of templates as any[]) {
      for (const id of row.sourceIds ?? []) {
        expect(sourceIds.has(id), `template ${row.id}: sourceId '${id}' not found`).toBe(true)
      }
    }
  })

  it('personas FK: every reasonId resolves', () => {
    for (const row of personas as any[]) {
      for (const id of row.reasonIds ?? []) {
        expect(reasonIds.has(id), `persona ${row.id}: reasonId '${id}' not found`).toBe(true)
      }
    }
  })

  it('personas FK: every templateId resolves', () => {
    for (const row of personas as any[]) {
      for (const id of row.templateIds ?? []) {
        expect(templateIds.has(id), `persona ${row.id}: templateId '${id}' not found`).toBe(true)
      }
    }
  })

  it('personas FK: every valueId resolves', () => {
    for (const row of personas as any[]) {
      for (const id of (row as any).valueIds ?? []) {
        expect(valueIds.has(id), `persona ${row.id}: valueId '${id}' not found`).toBe(true)
      }
    }
  })

  it('persona-log FK: every activityId resolves', () => {
    for (const row of personaLog as any[]) {
      expect(activityIds.has(row.activityId), `log row: activityId '${row.activityId}' not found`).toBe(true)
    }
  })

  it('persona-log FK: every templateId resolves', () => {
    for (const row of personaLog as any[]) {
      expect(templateIds.has(row.templateId), `log row: templateId '${row.templateId}' not found`).toBe(true)
    }
  })

  it('persona-log FK: every personaId resolves', () => {
    for (const row of personaLog as any[]) {
      expect(personaIds.has(row.personaId), `log row: personaId '${row.personaId}' not found`).toBe(true)
    }
  })

  it('persona-checkins FK: every personaId resolves', () => {
    for (const row of personaCheckins as any[]) {
      expect(personaIds.has(row.personaId), `check-in row: personaId '${row.personaId}' not found`).toBe(true)
    }
  })

  it('persona seed rows are relative to today: every log and check-in row has an integer dayOffset <= 0 and no date field', () => {
    // The repo overwrites `date` with addDays(today, dayOffset), so an absolute `date` renders as NaN-NaN-NaN.
    // `<= 0` is deliberately tighter than "numeric dayOffset": a positive offset would be seed history in the future.
    const sources: Array<[string, any[]]> = [
      ['persona-log.json', personaLog as any[]],
      ['persona-checkins.json', personaCheckins as any[]],
    ]
    for (const [file, rows] of sources) {
      for (const row of rows) {
        expect(Number.isInteger(row.dayOffset), `${file} row '${row.id}': dayOffset is not an integer`).toBe(true)
        expect(row.dayOffset <= 0, `${file} row '${row.id}': dayOffset ${row.dayOffset} is in the future`).toBe(true)
        expect('date' in row, `${file} row '${row.id}': has an absolute date field`).toBe(false)
      }
    }
  })

  it('every reason has a rank-1 template', () => {
    // The planner selects the rank-1 template as the default offer for each reason.
    // A reason with no rank-1 row silently produces no template for that reason.
    for (const id of reasonIds) {
      const hasRank1 = (reasonTemplates as any[]).some(
        (row) => row.reasonId === id && row.rank === 1
      )
      expect(hasRank1, `reason '${id}' has no rank-1 row in reason-templates`).toBe(true)
    }
  })

  it('every activity has a non-empty twoMinuteVersion', () => {
    // A blank twoMinuteVersion means the P2 low-energy path has nothing to lead with (G3).
    for (const row of activities as any[]) {
      expect(
        typeof row.twoMinuteVersion === 'string' && row.twoMinuteVersion.trim().length > 0,
        `activity ${row.id}: twoMinuteVersion is blank or missing`
      ).toBe(true)
    }
  })

  it('no banned words in user-facing text', () => {
    // Machine-checkable half of the tone rule. A human read is still needed for synonyms.
    function assertNoban(text: string, file: string, rowId: string, field: string) {
      for (const word of BANNED_WORDS) {
        expect(
          text.toLowerCase().includes(word),
          `${file} row ${rowId} field '${field}' contains banned word '${word}'`
        ).toBe(false)
      }
    }

    for (const row of reasons as any[]) {
      assertNoban(row.label ?? '', 'reasons', row.id, 'label')
      assertNoban(row.helper ?? '', 'reasons', row.id, 'helper')
    }
    for (const row of activities as any[]) {
      assertNoban(row.title ?? '', 'activities', row.id, 'title')
      assertNoban(row.twoMinuteVersion ?? '', 'activities', row.id, 'twoMinuteVersion')
      assertNoban(row.cue ?? '', 'activities', row.id, 'cue')
    }
    for (const row of templates as any[]) {
      assertNoban(row.title ?? '', 'templates', row.id, 'title')
      // summary is not on the TypeScript Template interface but may exist in the JSON
      if (typeof row.summary === 'string') {
        assertNoban(row.summary, 'templates', row.id, 'summary')
      }
    }
    // Digest item titles are user-facing (shown on /digest); a banned word in a
    // placeholder title would slip past a tone review that only reads copy.ts.
    for (const row of digestItems as any[]) {
      assertNoban(row.title ?? '', 'digest-items', row.id, 'title')
    }
  })

  it('every social activity has 2–3 non-empty starters', () => {
    // starters feed the connection-and-buddy starter-phrase picker; a social row with
    // no starters (or only one) leaves the UI with nothing to offer the user.
    for (const row of activities as any[]) {
      if (row.category !== 'social') continue
      expect(
        Array.isArray(row.starters),
        `activity ${row.id}: starters must be an array`
      ).toBe(true)
      expect(
        row.starters.length >= 2 && row.starters.length <= 3,
        `activity ${row.id}: starters must have 2–3 entries, found ${row.starters?.length}`
      ).toBe(true)
      for (const starter of row.starters) {
        expect(
          typeof starter === 'string' && starter.trim().length > 0,
          `activity ${row.id}: each starter must be a non-empty string`
        ).toBe(true)
      }
    }
  })

  it('no non-social activity has starters', () => {
    // starters are a social-category concern; a non-social row that accidentally gains
    // a starters field would be served to the wrong UI path.
    for (const row of activities as any[]) {
      if (row.category === 'social') continue
      expect(
        row.starters === undefined || row.starters === null,
        `activity ${row.id} (category '${row.category}'): non-social rows must not have starters`
      ).toBe(true)
    }
  })

  it('every character card displayName yields a non-empty first name with no comma', () => {
    // The login card title is personaFirstName(displayName); a displayName that breaks the
    // "first name, optional comma and prose" convention would render a blank or prose title.
    for (const card of getCharacterCards()) {
      const name = personaFirstName(card.displayName)
      expect(name.length > 0, `persona ${card.id}: first name of '${card.displayName}' is empty`).toBe(true)
      expect(name.includes(','), `persona ${card.id}: first name '${name}' contains a comma`).toBe(false)
    }
  })

  it('personas sharedActivities FK: every activityId resolves', () => {
    // SHARED_ACTIVITY_IDS is built from the same ids, so a typo here is caught before
    // it can silently produce a phantom id in the runtime set.
    for (const persona of personas as any[]) {
      for (const entry of (persona.sharedActivities ?? []) as any[]) {
        expect(
          activityIds.has(entry.activityId),
          `persona ${persona.id}: sharedActivities activityId '${entry.activityId}' not found in activities`
        ).toBe(true)
      }
    }
  })

  // ─── Evidence sources: link form, citation, uniqueness ──────────────────────

  it('sources: every url is a DOI or PubMed link', () => {
    const problems = urlProblems(sources as any[])
    expect(problems, problems.join('; ')).toEqual([])
  })

  it('sources: every citation is a non-empty string', () => {
    const problems = citationProblems(sources as any[])
    expect(problems, problems.join('; ')).toEqual([])
  })

  it('sources: ids and links are unique', () => {
    const problems = uniquenessProblems(sources as any[])
    expect(problems, problems.join('; ')).toEqual([])
  })

  // ─── Evidence sources: permanent negative cases ─────────────────────────────

  const GOOD_DOI = 'https://doi.org/10.1371/journal.pone.0100000'
  const GOOD_PUBMED = 'https://pubmed.ncbi.nlm.nih.gov/12345678/'

  it('urlProblems accepts the good DOI and PubMed links', () => {
    const rows = [
      { id: 'src-doi', url: GOOD_DOI },
      { id: 'src-pubmed', url: GOOD_PUBMED },
    ]
    expect(urlProblems(rows)).toEqual([])
  })

  it('urlProblems rejects every malformed link', () => {
    const badUrls: Array<[string, string]> = [
      ['http DOI link', 'http://doi.org/10.1371/journal.pone.0100000'],
      ['http PubMed link', 'http://pubmed.ncbi.nlm.nih.gov/12345678/'],
      ['dx.doi.org host', 'https://dx.doi.org/10.1371/journal.pone.0100000'],
      ['www.doi.org host', 'https://www.doi.org/10.1371/journal.pone.0100000'],
      ['bare DOI', '10.1371/journal.pone.0100000'],
      ['doi: prefix', 'doi:10.1371/journal.pone.0100000'],
      ['leading space', ` ${GOOD_DOI}`],
      ['trailing space', `${GOOD_DOI} `],
      ['trailing newline', `${GOOD_DOI}\n`],
      ['empty DOI suffix', 'https://doi.org/10.1371/'],
      ['registrant under four digits', 'https://doi.org/10.137/journal.pone.0100000'],
      ['trailing full stop', `${GOOD_DOI}.`],
      ['PubMed without trailing slash', 'https://pubmed.ncbi.nlm.nih.gov/12345678'],
      ['old PubMed form', 'https://www.ncbi.nlm.nih.gov/pubmed/12345678'],
      ['PubMed Central', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC1234567/'],
    ]
    for (const [label, url] of badUrls) {
      const problems = urlProblems([{ id: 'src-bad', url }])
      expect(problems.length === 1 && problems[0].includes('src-bad'), `${label}: ${problems.join('; ')}`).toBe(true)
    }
  })

  it('urlProblems reports a missing or non-string url', () => {
    const rows: Array<[string, any]> = [
      ['url missing', { id: 'src-no-url', citation: 'A citation.' }],
      ['url a number', { id: 'src-num-url', url: 123 }],
    ]
    for (const [label, row] of rows) {
      const problems = urlProblems([row])
      expect(problems, label).toEqual([`${row.id}: url is missing or not a string`])
    }
  })

  it('citationProblems rejects an empty, blank or missing citation', () => {
    const rows: Array<[string, any]> = [
      ['empty string', { id: 'src-empty', url: GOOD_DOI, citation: '' }],
      ['whitespace only', { id: 'src-blank', url: GOOD_DOI, citation: '   ' }],
      ['key absent', { id: 'src-none', url: GOOD_DOI }],
    ]
    for (const [label, row] of rows) {
      const problems = citationProblems([row])
      expect(problems.length === 1 && problems[0].includes(row.id), `${label}: ${problems.join('; ')}`).toBe(true)
    }
  })

  it('uniquenessProblems rejects a repeated id', () => {
    const problems = uniquenessProblems([
      { id: 'src-dup', url: GOOD_DOI },
      { id: 'src-dup', url: GOOD_PUBMED },
    ])
    expect(problems.length === 1 && problems[0].includes('src-dup'), problems.join('; ')).toBe(true)
  })

  it('uniquenessProblems rejects links that differ only in letter case', () => {
    const problems = uniquenessProblems([
      { id: 'src-lower', url: GOOD_DOI },
      { id: 'src-upper', url: 'https://doi.org/10.1371/JOURNAL.PONE.0100000' },
    ])
    expect(
      problems.length === 1 && problems[0].includes('src-lower') && problems[0].includes('src-upper'),
      problems.join('; ')
    ).toBe(true)
  })

  it('uniquenessProblems ignores rows whose url is missing or not a string', () => {
    const rows = [
      { id: 'src-no-url' },
      { id: 'src-num-url', url: 123 },
    ]
    expect(() => uniquenessProblems(rows)).not.toThrow()
    expect(uniquenessProblems(rows)).toEqual([])
  })
})

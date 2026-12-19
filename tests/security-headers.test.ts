/**
 * security-headers.test.ts — source-scan guard for the security headers and MIME types that
 * nginx/default.conf sends with the static export.
 *
 * The deployed demo sends three security headers on every response: a Content-Security-Policy,
 * `X-Content-Type-Options: nosniff` and `X-Frame-Options: SAMEORIGIN`. This file fails when one of
 * them is lost, doubled, moved into a `location` (where it would strip every server-level header
 * from that location), loses `always` (without which nginx omits it on the 404 page), or when the
 * policy loosens its key directives. It also fails when `include mime.types` is lost or moved:
 * the server-level `types` block replaces the http-level types, and without the include every
 * script and stylesheet would be served as application/octet-stream, which `nosniff` makes
 * browsers refuse.
 *
 * What it cannot prove: it reads the file as text, so it proves the configuration says the right
 * thing, not that it is served. It does not prove that nginx parses the file, that the headers
 * appear on any real response, or that the policy lets every exported page run. No automatic
 * check designed so far proves the served headers.
 *
 * Environment: Vitest node (no DOM). Nothing from tests/robots.test.ts is imported: its walker
 * splits at every `;`, and the policy string carries `;` inside double quotes.
 */
import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'

// process.cwd() is the repo root under `npm run test` (vitest.config.ts sets no root).
const ROOT = process.cwd()
const nginxSrc = fs.readFileSync(path.join(ROOT, 'nginx', 'default.conf'), 'utf8')

/** One line with its `#` comment removed; a `#` inside a double-quoted string is kept. */
function stripComment(line: string): string {
  let inString = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inString && ch === '\\') i++
    else if (ch === '"') inString = !inString
    else if (ch === '#' && !inString) return line.slice(0, i)
  }
  return line
}

const nginx = nginxSrc.split(/\r?\n/).map(stripComment).join('\n')

/** `parents` are indexes into the walked block list, outermost first; `pos` is a character offset. */
type Block = { header: string; parents: number[]; pos: number }
type Statement = { text: string; parents: number[]; pos: number }

/**
 * Walks the stripped config character by character, keeping a stack of the open blocks. Inside a
 * double-quoted string `;`, `{` and `}` are ordinary characters, so the policy stays one
 * statement. Every statement and block records the offset of its first character, so the order of
 * two directives can be compared.
 */
function walk(src: string): { statements: Statement[]; blocks: Block[] } {
  const statements: Statement[] = []
  const blocks: Block[] = []
  const stack: number[] = []
  let current = ''
  let start = -1
  let inString = false
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
  const reset = () => {
    current = ''
    start = -1
  }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inString) {
      current += ch
      if (ch === '\\' && i + 1 < src.length) current += src[++i]
      else if (ch === '"') inString = false
    } else if (ch === '"') {
      if (start < 0) start = i
      current += ch
      inString = true
    } else if (ch === '{') {
      blocks.push({ header: norm(current), parents: [...stack], pos: start < 0 ? i : start })
      stack.push(blocks.length - 1)
      reset()
    } else if (ch === '}') {
      stack.pop()
      reset()
    } else if (ch === ';') {
      statements.push({ text: norm(current), parents: [...stack], pos: start < 0 ? i : start })
      reset()
    } else {
      if (start < 0 && !/\s/.test(ch)) start = i
      current += ch
    }
  }
  return { statements, blocks }
}

const { statements, blocks } = walk(nginx)
const innermost = (parents: number[]) =>
  parents.length > 0 ? blocks[parents[parents.length - 1]].header : ''
const insideBlock = (s: Statement, id: number) => s.parents.includes(id)

/** The single `add_header` statement naming `name`; fails unless there is exactly one. */
function headerStatement(name: string): Statement {
  const found = statements.filter((s) => s.text.split(' ')[0] === 'add_header' && s.text.split(' ')[1] === name)
  expect(found).toHaveLength(1)
  return found[0]
}

/** The value of an `add_header` statement, without surrounding double quotes. */
function headerValue(s: Statement): string {
  const match = s.text.match(/^add_header \S+ ("(?:[^"\\]|\\.)*"|\S+)/)
  expect(match).not.toBeNull()
  return match![1].replace(/^"(.*)"$/, '$1')
}

describe('nginx security headers', () => {
  for (const name of ['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options']) {
    it(`sends ${name} once, at server level, with always`, () => {
      const s = headerStatement(name)
      expect(innermost(s.parents).startsWith('server')).toBe(true)
      expect(s.text.endsWith(' always')).toBe(true)
    })
  }

  it('the policy keeps its key directives and never allows eval', () => {
    const policy = headerValue(headerStatement('Content-Security-Policy'))
    expect(policy).toContain("default-src 'self'")
    expect(policy).toContain("object-src 'none'")
    expect(policy).toContain("frame-ancestors 'self'")
    expect(policy).not.toContain("'unsafe-eval'")
  })

  it('X-Frame-Options is SAMEORIGIN, matching the policy frame-ancestors', () => {
    // Both say "same origin only" on purpose: browsers that know CSP use frame-ancestors and
    // ignore X-Frame-Options, older ones use only X-Frame-Options, so the two must not disagree.
    expect(headerValue(headerStatement('X-Frame-Options'))).toBe('SAMEORIGIN')
    expect(headerValue(headerStatement('Content-Security-Policy'))).toContain("frame-ancestors 'self'")
  })
})

describe('nginx MIME types', () => {
  it('includes mime.types once, at server level, above the webmanifest types block', () => {
    const includes = statements.filter((s) => s.text === 'include mime.types')
    expect(includes).toHaveLength(1)
    const header = innermost(includes[0].parents)
    expect(header.startsWith('server')).toBe(true)
    expect(header.startsWith('types')).toBe(false)

    const manifestBlocks = blocks
      .map((b, id) => ({ b, id }))
      .filter(({ b }) => b.header === 'types' && innermost(b.parents).startsWith('server'))
      .filter(({ id }) => statements.some((s) => insideBlock(s, id) && s.text.includes('webmanifest')))
    expect(manifestBlocks).toHaveLength(1)
    expect(includes[0].pos).toBeLessThan(manifestBlocks[0].b.pos)
  })

  it('no types block contains an include', () => {
    const typesIds = blocks.map((b, id) => (b.header.startsWith('types') ? id : -1)).filter((id) => id >= 0)
    const offenders = statements.filter(
      (s) => s.text.startsWith('include') && typesIds.some((id) => insideBlock(s, id)),
    )
    expect(offenders).toEqual([])
  })
})

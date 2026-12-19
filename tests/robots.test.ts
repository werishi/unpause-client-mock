/**
 * robots.test.ts — source-scan guard for the search-index instruction.
 *
 * The deployed demo tells search engines not to list its app screens in two places: the
 * `robots` metadata in app/layout.tsx (inherited by every exported page) with the landing page
 * app/page.tsx as the one indexable exception, and the `X-Robots-Tag` header that
 * nginx/default.conf sends with every file except the landing page. This file fails when either
 * place loses the instruction, when a second page starts declaring its own robots value, or when
 * a `location` block gains an `add_header` (which would silently strip every server-level header
 * from that location).
 *
 * What it cannot prove: it reads files as text, so it proves the configuration says the right
 * thing, not that it is served. It does not prove that nginx parses the file, that conf.d is
 * included in http context in the image, that the header appears on a 404, a 304 or a
 * /_next/static/ response, or that the built HTML carries the meta tags. No automatic check
 * designed so far proves the served header.
 *
 * Environment: Vitest node (no DOM). No `.tsx` module is imported, because importing
 * app/layout.tsx would pull in globals.css and the client providers.
 */
import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'

// process.cwd() is the repo root under `npm run test` (vitest.config.ts sets no root).
const ROOT = process.cwd()
const layoutSrc = fs.readFileSync(path.join(ROOT, 'app', 'layout.tsx'), 'utf8')
const pageSrc = fs.readFileSync(path.join(ROOT, 'app', 'page.tsx'), 'utf8')
const nginxSrc = fs.readFileSync(path.join(ROOT, 'nginx', 'default.conf'), 'utf8')

/** The text of the `metadata` object: from `export const metadata` to its closing `};`. */
function metadataBlock(src: string): string {
  const start = src.indexOf('export const metadata')
  expect(start).toBeGreaterThanOrEqual(0)
  const end = src.indexOf('};', start)
  expect(end).toBeGreaterThan(start)
  return src.slice(start, end)
}

/** The body of the `robots: { ... }` entry inside a metadata block, or null. */
function robotsEntry(block: string): string | null {
  const match = block.match(/robots:\s*\{([^}]*)\}/)
  return match ? match[1] : null
}

/** Every `.ts` / `.tsx` file under `dir`, as paths relative to `base` with forward slashes. */
function sourceFiles(dir: string, base: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(full, base))
    else if (/\.tsx?$/.test(entry.name)) out.push(path.relative(base, full).split(path.sep).join('/'))
  }
  return out
}

// nginx config with `#` comments removed, per line from `#` to the end of the line.
const nginx = nginxSrc
  .split(/\r?\n/)
  .map((line) => line.replace(/#.*$/, ''))
  .join('\n')

type Statement = { text: string; blocks: string[] }
type Block = { header: string; blocks: string[] }

/**
 * Walks the stripped config character by character, keeping a stack of the headers of the open
 * blocks (the text before each `{`). Every `;`-terminated statement is recorded with the stack it
 * sits in, so a directive at server depth can be told from one inside a location, which a regular
 * expression alone cannot do.
 */
function walk(src: string): { statements: Statement[]; blocks: Block[] } {
  const statements: Statement[] = []
  const blocks: Block[] = []
  const stack: string[] = []
  let current = ''
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
  for (const ch of src) {
    if (ch === '{') {
      const header = norm(current)
      blocks.push({ header, blocks: [...stack] })
      stack.push(header)
      current = ''
    } else if (ch === '}') {
      stack.pop()
      current = ''
    } else if (ch === ';') {
      statements.push({ text: norm(current), blocks: [...stack] })
      current = ''
    } else {
      current += ch
    }
  }
  return { statements, blocks }
}

const { statements, blocks } = walk(nginx)
const innermost = (s: Statement) => s.blocks[s.blocks.length - 1] ?? ''
const count = (re: RegExp) => (nginx.match(re) ?? []).length

describe('robots metadata', () => {
  it('root layout sets robots to index: false, follow: false', () => {
    const entry = robotsEntry(metadataBlock(layoutSrc))
    expect(entry).not.toBeNull()
    expect(entry).toContain('index: false')
    expect(entry).toContain('follow: false')
  })

  it('landing page sets robots to index: true', () => {
    const entry = robotsEntry(metadataBlock(pageSrc))
    expect(entry).not.toBeNull()
    expect(entry).toContain('index: true')
  })

  it('no other file under app/ declares robots or generateMetadata', () => {
    // A route meant to be indexable is added to this list on purpose, together with its own
    // nginx map exception; any other robots value under app/ is a mistake.
    const allowed = ['layout.tsx', 'page.tsx']
    const appDir = path.join(ROOT, 'app')
    const offenders = sourceFiles(appDir, appDir)
      .filter((rel) => !allowed.includes(rel))
      .filter((rel) => {
        const src = fs.readFileSync(path.join(appDir, rel), 'utf8')
        return src.includes('robots:') || src.includes('generateMetadata')
      })
    expect(offenders).toEqual([])
  })
})

describe('nginx robots header', () => {
  it('sends X-Robots-Tag once, at server level, from the robots map', () => {
    expect(count(/X-Robots-Tag/g)).toBe(1)
    const header = statements.filter((s) => s.text.includes('X-Robots-Tag'))
    expect(header).toHaveLength(1)
    expect(header[0].text).toMatch(/^add_header X-Robots-Tag \$robots_tag always$/)
    expect(innermost(header[0]).startsWith('server')).toBe(true)

    const maps = blocks.filter((b) => /^map \$uri \$robots_tag$/.test(b.header))
    expect(maps).toHaveLength(1)
    const entries = new Map<string, string>()
    for (const s of statements.filter((st) => innermost(st) === maps[0].header)) {
      const match = s.text.match(/^(\S+)\s+(.*)$/)
      if (match) entries.set(match[1], match[2])
    }
    expect(entries.get('default')).toBe('"noindex, nofollow"')
    expect(entries.get('"/"')).toBe('""')
    expect(entries.get('"/index.html"')).toBe('""')
  })

  it('no location block carries an add_header', () => {
    const inLocation = statements.filter(
      (s) => s.text.startsWith('add_header') && s.blocks.some((h) => h.startsWith('location')),
    )
    expect(inLocation).toEqual([])
  })

  it('the static Cache-Control map and header are not doubled', () => {
    expect(count(/map\s+\$uri\s+\$static_cache_control/g)).toBeLessThanOrEqual(1)
    expect(count(/add_header\s+Cache-Control/g)).toBeLessThanOrEqual(1)
  })
})

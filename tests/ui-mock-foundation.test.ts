/**
 * ui-mock-foundation.test.ts — guard for the UI mock pages under app/ui-mock/.
 *
 * The promise this file protects: a public (production) build answers 404 for /ui-mock and
 * never contains a design page. It also pins the structure that keeps that promise true: the
 * phase test in next.config.ts that adds the "uimock.tsx" page extension only for the dev server
 * or an explicit UI_MOCK=1 build, the flag staying out of the Dockerfile, CI and nginx, the
 * naming rule that no route file under app/ui-mock/ carries a plain route-file name, the
 * ShellFrame bypass that draws UI mock pages without the real chrome, and the palette form in
 * app/globals.css that lets a UI mock page force light or dark.
 *
 * What it cannot prove: it reads files as text and calls the config function, so it proves the
 * configuration says the right thing, not that a build omits out/ui-mock/. That is proved by the
 * verifier's two-build check and by the CI probe in .github/workflows/ci.yml, which requests
 * /ui-mock/ from the built image and expects 404. It does not read `.env*` files, so a flag
 * added there is not caught (only .dockerignore keeps those files out of the image).
 *
 * Environment: Vitest node (no DOM). No `.tsx` module is imported; next.config.ts is plain
 * TypeScript and imports only next/constants.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import config from '../next.config'
import { UI_MOCK_ROOT } from '@/lib/domain/routes'

// process.cwd() is the repo root under `npm run test` (vitest.config.ts sets no root).
const ROOT = process.cwd()
const read = (...parts: string[]) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8')

// Phase names as literals rather than next/constants, so a renamed constant cannot make the
// config and this test agree on a wrong value.
const DEV = 'phase-development-server'
const BUILD = 'phase-production-build'
const extensions = (phase: string) => config(phase).pageExtensions ?? []

// ─── Guard (pageExtensions) ──────────────────────────────────────────────────

describe('guard: pageExtensions', () => {
  let saved: string | undefined

  beforeEach(() => {
    saved = process.env.UI_MOCK
    delete process.env.UI_MOCK
  })

  afterEach(() => {
    if (saved === undefined) delete process.env.UI_MOCK
    else process.env.UI_MOCK = saved
  })

  // protects: design pages are reachable on the dev server
  it('the dev server discovers uimock.tsx pages', () => {
    expect(extensions(DEV)).toContain('uimock.tsx')
  })

  // protects: a production build never contains a design page
  it('a production build without the flag does not discover uimock.tsx pages', () => {
    expect(extensions(BUILD)).not.toContain('uimock.tsx')
  })

  // protects: a local static preview can opt in explicitly
  it('a production build with UI_MOCK=1 discovers uimock.tsx pages', () => {
    process.env.UI_MOCK = '1'
    expect(extensions(BUILD)).toContain('uimock.tsx')
  })

  // protects: only the literal 1 enables the flag, so UI_MOCK=0 keeps design pages out
  it('a production build with UI_MOCK=0 does not discover uimock.tsx pages', () => {
    process.env.UI_MOCK = '0'
    expect(extensions(BUILD)).not.toContain('uimock.tsx')
  })

  // protects: the phase function still returns the static-export settings the image relies on
  it('the production config keeps output export, trailingSlash and dev.local', () => {
    const c = config(BUILD)
    expect(c.output).toBe('export')
    expect(c.trailingSlash).toBe(true)
    expect(c.allowedDevOrigins ?? []).toContain('dev.local')
  })
})

// ─── Flag containment ────────────────────────────────────────────────────────

describe('flag containment', () => {
  // protects: no file that builds or serves the public image turns the design pages on
  it.each(['Dockerfile', '.github/workflows/ci.yml', 'nginx/default.conf'])(
    '%s never sets the UI mock flag',
    (file) => {
      expect(read(...file.split('/'))).not.toContain('UI_MOCK')
    },
  )
})

// ─── Naming rule ─────────────────────────────────────────────────────────────

/** Every file under `dir`, recursively, including `_`-prefixed folders, as paths relative to `base`. */
function allFiles(dir: string, base: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...allFiles(full, base))
    else out.push(path.relative(base, full).split(path.sep).join('/'))
  }
  return out
}

describe('naming rule', () => {
  // UI_MOCK_ROOT is '/ui-mock'; its folder under app/ has the same name without the slash.
  const uiMockDir = path.join(ROOT, 'app', UI_MOCK_ROOT.replace(/^\//, ''))

  // protects: the walk below cannot pass vacuously on a missing or emptied folder
  it('app/ui-mock/ exists with its uimock layout and page', () => {
    expect(fs.existsSync(uiMockDir)).toBe(true)
    const names = fs.readdirSync(uiMockDir)
    expect(names).toContain('layout.uimock.tsx')
    expect(names).toContain('page.uimock.tsx')
  })

  // protects: no file under app/ui-mock/ is discovered by a production build
  it('no file under app/ui-mock/ carries a plain route-file name', () => {
    const routeFile = /^(page|layout|not-found|route|loading|error|global-error|template|default)\.(tsx|ts|jsx|js)$/
    const offenders = allFiles(uiMockDir, uiMockDir).filter((rel) => routeFile.test(rel.split('/').pop() ?? ''))
    expect(offenders, `route-file names under app/ui-mock/: ${offenders.join(', ')}`).toEqual([])
  })
})

// ─── Shell bypass ────────────────────────────────────────────────────────────

describe('shell bypass', () => {
  const shellSrc = read('components', 'ShellFrame.tsx')

  // protects: UI mock pages are drawn without the real chrome, gate and banner
  it('ShellFrame returns early for UI mock routes, after its hooks and before the bare branch', () => {
    expect(shellSrc).toContain('isUiMockRoute(pathname)')
    // Line-anchored on purpose: a comment that quotes the call must not satisfy or break the check.
    const bypass = shellSrc.search(/^\s*if \(isUiMockRoute\(pathname\)\)/m)
    const firstEffect = shellSrc.indexOf('useEffect(')
    const bare = shellSrc.search(/^\s*if \(bare\)/m)
    expect(bypass).toBeGreaterThanOrEqual(0)
    expect(firstEffect).toBeGreaterThanOrEqual(0)
    expect(bare).toBeGreaterThanOrEqual(0)
    // After the hooks, so the early return does not break the rules of hooks.
    expect(bypass).toBeGreaterThan(firstEffect)
    // Before the bare branch, so a UI mock page never reaches real chrome.
    expect(bypass).toBeLessThan(bare)
  })
})

// ─── Palette ─────────────────────────────────────────────────────────────────

type CssBlock = { header: string; body: string }

/**
 * Every block opened at brace depth 0, with its header (the text since the previous depth-0 `;`
 * or `}`, trimmed) and its body (everything between its braces). Limit: braces inside CSS
 * strings are not understood; app/globals.css has none, so no real parser is built for them.
 */
function topLevelBlocks(css: string): CssBlock[] {
  const blocks: CssBlock[] = []
  let depth = 0
  let header = ''
  let bodyStart = 0
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (ch === '{') {
      if (depth === 0) bodyStart = i + 1
      depth++
    } else if (ch === '}') {
      depth--
      if (depth === 0) {
        blocks.push({ header: header.trim(), body: css.slice(bodyStart, i) })
        header = ''
      }
    } else if (depth === 0) {
      if (ch === ';') header = ''
      else header += ch
    }
  }
  return blocks
}

describe('palette', () => {
  const css = read('app', 'globals.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = topLevelBlocks(css)

  // protects: the dark variant follows the forced scheme attribute of a UI mock page
  it('globals.css defines the dark variant on the UI mock scheme attribute', () => {
    expect(css).toContain('@custom-variant dark')
    expect(css).toContain('data-ui-mock-scheme="dark"')
    expect(css).toContain('@variant dark')
  })

  // protects: a forced light page never shows dark colours from an old top-level media block
  it('no top-level prefers-color-scheme dark block sets a colour token', () => {
    const darkMedia = /^@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/
    const offenders = blocks.filter((b) => darkMedia.test(b.header) && b.body.includes('--color-'))
    expect(offenders.map((b) => b.header)).toEqual([])
  })

  // protects: the dark palette still exists, so deleting it cannot satisfy the case above
  it('a top-level :root block sets the colour tokens through @variant dark', () => {
    const palette = blocks.filter(
      (b) => b.header === ':root' && b.body.includes('@variant dark') && b.body.includes('--color-'),
    )
    expect(palette.length).toBeGreaterThanOrEqual(1)
  })
})

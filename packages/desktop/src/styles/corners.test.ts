// Every corner follows the squircle, or this test fails.
//
// Miguel, 2026-11-21: "Make all round corners in Aleph follow the squircle
// geometry." (design-system D137; docs/plans/frontend-pass.md, part 3.)
//
// `corner-shape: squircle` is set once, at no weight, on every box
// (`global.css`), so a rule that says `border-radius: var(--radius-md)` draws
// a squircle with nothing more. The four radius tokens are today's corners
// times 1.84: a squircle's corner cuts the diagonal at 6.5 px where a round
// one cuts it at 12 px, and at 1.84 times the radius it cuts at 12 px again,
// so every corner keeps the size it had. What is round stays round: a circle
// or a pill takes `--radius-full` with `corner-shape: round`.
//
// A failure means a corner was written another way. Held here:
//
//   1. The four tokens hold the squircle's values; `--radius-pill` is gone.
//   2. `global.css` sets the shape once, on every box and pseudo-element.
//   3. A rule whose radius makes a circle or a pill (`50%`, `--radius-full`,
//      `--radius-round`) says `corner-shape: round`.
//   4. A `border-radius` is a token, `calc()` of a token, 0, `inherit`, a
//      mark of 1 to 3 px, or the caret's own half-width: nothing else.
//
// ALLOWED_RADII may SHRINK and never grow, and a dead entry fails.
//
// If you are here because the test failed: a corner takes a radius token,
// which draws the squircle. A circle or a pill takes `--radius-full` with
// `corner-shape: round`. Adding to ALLOWED_RADII is the wrong fix unless the
// shape can't be drawn with a token.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(process.cwd(), 'src')
const STYLES = join(ROOT, 'styles')

/** `file: selector: value` of a `border-radius` outside the scale. Starts empty. */
const ALLOWED_RADII = new Set<string>([])

const TOKENS: Record<string, string> = { '--radius-xs': '7px', '--radius-sm': '11px', '--radius-md': '18px', '--radius-lg': '26px' }

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')

interface Rule { file: string; selector: string; body: string }

/** Every rule of every stylesheet in src/styles, comments off. */
function rules(): Rule[] {
  const out: Rule[] = []
  for (const file of readdirSync(STYLES).filter((f) => f.endsWith('.css')).sort()) {
    const css = stripComments(readFileSync(join(STYLES, file), 'utf8'))
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1]!.split(/\s+/).join(' ').trim()
      if (selector && !selector.startsWith('@')) out.push({ file, selector, body: m[2]! })
    }
  }
  return out
}

/** The value a rule gives a property, or null. */
function valueOf(body: string, prop: string): string | null {
  const m = new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+)`).exec(body)
  return m ? m[1]!.trim() : null
}

const ROUND_VALUES = new Set(['50%', 'var(--radius-full)', 'var(--radius-round)'])
const TOKEN = /^var\(--radius-(xs|sm|md|lg)\)$/
const OK_PART = (part: string) =>
  TOKEN.test(part) || /^calc\(var\(--radius-(xs|sm|md|lg)\) [-+] \d+px\)$/.test(part) || part === '0' || /^[123]px$/.test(part)
const CARET = 'calc(var(--caret-width) / 2)'

/** A value's top-level parts: spaces inside `calc()` stay. */
function parts(value: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of value) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (depth === 0 && ch === ' ') {
      if (cur) out.push(cur)
      cur = ''
    } else cur += ch
  }
  if (cur) out.push(cur)
  return out
}

function outsideTheScale(): string[] {
  const found: string[] = []
  for (const { file, selector, body } of rules()) {
    const value = valueOf(body, 'border-radius')
    if (value === null || ROUND_VALUES.has(value) || value === 'inherit' || value === CARET) continue
    if (parts(value).every(OK_PART)) continue
    found.push(`${file}: ${selector}: ${value}`)
  }
  return found
}

describe('every corner follows the squircle', () => {
  it('the four radius tokens hold the squircle values', () => {
    const tokens = readFileSync(join(STYLES, 'tokens.css'), 'utf8')
    for (const [name, value] of Object.entries(TOKENS)) {
      expect(tokens, `${name} must be ${value} (today's corner × 1.84)`).toMatch(new RegExp(`${name}:\\s*${value};`))
    }
    expect(tokens).toMatch(/--radius-full:\s*999px;/)
  })

  it('global.css sets the squircle once, on every box and every ::before and ::after', () => {
    const global = stripComments(readFileSync(join(STYLES, 'global.css'), 'utf8'))
    expect(global).toMatch(/:where\(\*\),\s*:where\(\*\)::before,\s*:where\(\*\)::after\s*\{\s*corner-shape:\s*squircle;\s*\}/)
  })

  // A pseudo-element can't sit inside `:where()` or `:is()`: the selector list
  // forgives it by dropping it, so the rule silently skips every ::before and
  // ::after (2026-11-22: a tag chip's hover fill, a `::before`, stayed round).
  it('no ::before or ::after sits inside :where() or :is()', () => {
    const inside = rules()
      .filter(({ selector }) => /:(?:where|is)\([^)]*::/.test(selector))
      .map(({ file, selector }) => `${file}: ${selector}`)
    expect(inside, 'Write the pseudo-element after the parenthesis: `:where(*)::before`.').toEqual([])
  })

  it('what is round says so: a circle or a pill takes `corner-shape: round`', () => {
    const missing = rules()
      .filter(({ body }) => ROUND_VALUES.has(valueOf(body, 'border-radius') ?? ''))
      .filter(({ body }) => valueOf(body, 'corner-shape') !== 'round')
      .map(({ file, selector }) => `${file}: ${selector}`)
    expect(
      missing,
      'A circle or a pill takes `--radius-full` with `corner-shape: round`: a squircle pill reads as a squarer capsule.',
    ).toEqual([])
  })

  it('the caret and a longhand corner say round too', () => {
    const missing = rules()
      .filter(({ body }) => valueOf(body, 'border-radius') === CARET || /(?:^|;|\s)border-(?:top|bottom)-(?:left|right)-radius\s*:/.test(body))
      .filter(({ body }) => valueOf(body, 'corner-shape') !== 'round')
      .map(({ file, selector }) => `${file}: ${selector}`)
    expect(missing, 'The caret and the thread\'s bend are round: add `corner-shape: round`.').toEqual([])
  })

  it('no border-radius is written outside the scale', () => {
    const unexpected = outsideTheScale().filter((r) => !ALLOWED_RADII.has(r))
    expect(
      unexpected,
      'A corner takes a radius token, which draws the squircle. A circle or a pill takes `--radius-full` with `corner-shape: round`.',
    ).toEqual([])
  })

  it('the allow-list has no dead entries', () => {
    const found = new Set(outsideTheScale())
    expect([...ALLOWED_RADII].filter((r) => !found.has(r)), 'ALLOWED_RADII names a radius that is gone: delete the entry').toEqual([])
  })

  it('--radius-pill appears nowhere', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? walk(path) : [path]
    })
    const files = walk(ROOT).filter((f) => /\.(css|tsx?)$/.test(f) && !/corners\.test\.ts$/.test(f))
    const hits = files.filter((f) => readFileSync(f, 'utf8').includes('--radius-pill')).map((f) => relative(ROOT, f))
    expect(hits, '`--radius-pill` meant a panel in one place and a pill in another: use --radius-lg or --radius-full with `corner-shape: round`.').toEqual([])
  })
})

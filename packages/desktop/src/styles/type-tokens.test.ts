// Typography comes from tokens, and only from tokens (design-system D46,
// docs/plans/code-and-type.md, C1).
//
// The set is one base, one ratio and one scale, five roles over them, three
// weights and the icon scale (`tokens.css`). It stays flexible only while
// nothing in the CSS writes a size, a weight, a line height, a tracking or a
// face of its own: one literal, and a change of the base or of the scale
// leaves that spot behind. Before C1 there were 47, and two names for every
// size. jsdom performs no layout, so this reads the source.

import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { present } from '@aleph/shared'

const DIR = import.meta.dirname
const TOKENS = readFileSync(resolve(DIR, '../../../look/src/tokens.css'), 'utf8')
const SHEETS = [...readdirSync(DIR).filter((f) => f.endsWith('.css') && f !== 'tokens.css'), '../../../look/src/outline.css'].map((f) => ({
  name: f,
  text: readFileSync(resolve(DIR, f), 'utf8'),
}))

/** Values a property may take without naming a token. */
const KEYWORDS = new Set(['inherit', 'initial', 'unset', 'normal', 'revert'])

describe('type tokens', () => {
  it('no sheet writes a size, weight, line height or tracking of its own', () => {
    const literals: string[] = []
    for (const { name, text } of SHEETS) {
      text.split('\n').forEach((line, i) => {
        const m = /^\s*(font-size|font-weight|line-height|letter-spacing)\s*:\s*([^;]+);/.exec(line)
        if (m === null) return
        const value = present(m[2]).trim()
        // A size of 0 draws no text: a run whose spaces only part what it
        // holds, as wide as its `word-spacing` (a row's inline tags, D115).
        if (value.includes('var(') || KEYWORDS.has(value) || (m[1] === 'font-size' && value === '0')) return
        literals.push(`${name}:${i + 1} ${String(m[1])}: ${value}`)
      })
    }
    expect(literals).toEqual([])
  })

  it('a face is named only in tokens.css', () => {
    const faces: string[] = []
    for (const { name, text } of SHEETS) {
      text.split('\n').forEach((line, i) => {
        const m = /^\s*font-family\s*:\s*([^;]+);/.exec(line)
        if (m !== null && !present(m[1]).includes('var(--font-') && !KEYWORDS.has(present(m[1]).trim())) faces.push(`${name}:${i + 1}`)
      })
    }
    expect(faces).toEqual([])
  })

  it('every type and icon token a sheet uses is defined', () => {
    const defined = new Set([...TOKENS.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1]))
    const missing = new Set<string>()
    for (const { text } of [...SHEETS, { text: TOKENS }]) {
      for (const m of text.matchAll(/var\((--(?:type|weight|leading|tracking|font|icon)-[a-z0-9-]+)/g)) {
        if (!defined.has(m[1])) missing.add(present(m[1]))
      }
    }
    expect([...missing]).toEqual([])
  })

  it('each role has its size, line height and tracking', () => {
    for (const role of ['caption', 'body', 'heading', 'title']) {
      for (const part of ['size', 'leading', 'tracking']) {
        expect(TOKENS, `--type-${role}-${part}`).toMatch(new RegExp(`--type-${role}-${part}:`))
      }
    }
    expect(TOKENS).toMatch(/--type-code-size:/)
    expect(TOKENS).toMatch(/--type-code-leading:/)
  })

  it('every size derives from the base, which the scale multiplies', () => {
    expect(TOKENS).toMatch(/--type-base:\s*calc\(var\(--type-base-size\) \* var\(--type-scale\)\)/)
    for (const role of ['caption', 'body', 'heading', 'title']) {
      const m = new RegExp(`--type-${role}-size:\\s*([^;]+);`).exec(TOKENS)
      expect(m?.[1], role).toContain('var(--type-base)')
    }
    for (const size of ['xs', 'sm', 'md', 'lg', 'xl']) {
      const m = new RegExp(`--icon-${size}:\\s*([^;]+);`).exec(TOKENS)
      expect(m?.[1], `--icon-${size}`).toContain('var(--type-scale)')
    }
  })
})

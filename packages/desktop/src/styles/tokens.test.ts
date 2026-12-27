// Keep the two dark blocks in step, and the colours out of them.
//
// A theme is chosen three ways: `:root` carries light, `[data-theme='dark']`
// carries an explicit choice, and a `prefers-color-scheme` block carries the
// system default. Since 2026-10-10 (design-system D10) every colour is
// written once, in the light block, as a `light-dark()` pair that the
// theme's `color-scheme` resolves; the last two blocks hold only what isn't
// a colour (the tint steps, the shadows), and describe the SAME values but
// are necessarily written twice, because a media condition cannot join a
// selector list.
//
// Nothing about editing one of them makes you edit the other, and the result
// of getting it wrong is invisible in the theme you happen to be testing in:
// pick Dark from the menu and the app is right, leave it on Auto and one
// value is stale. That is the kind of defect that survives review, so it
// fails here instead; and a colour written back into a dark block, where its
// dark side would drift from the pair, fails here too.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { present } from '@aleph/shared'

const TOKENS = readFileSync(resolve(import.meta.dirname, '../../../look/src/tokens.css'), 'utf8')

/**
 * The custom properties declared by the rule that starts on `line`, read to the
 * matching closing brace so a nested block cannot leak in.
 */
function declarationsAfter(line: number): Map<string, string> {
  const lines = TOKENS.split('\n')
  const out = new Map<string, string>()
  let depth = 0
  for (let i = line; i < lines.length; i++) {
    const text = lines[i] ?? ''
    depth += (text.match(/\{/g) ?? []).length - (text.match(/\}/g) ?? []).length
    const match = /^\s*(--[a-zA-Z0-9-]+)\s*:\s*(.+?);/.exec(text)
    if (match?.[1] !== undefined && match[2] !== undefined) out.set(match[1], match[2].trim())
    if (depth === 0 && i > line) break
  }
  return out
}

function ruleLine(selector: string): number {
  const index = TOKENS.split('\n').findIndex(l => l.trim().startsWith(selector))
  expect(index, `tokens.css still declares ${selector}`).toBeGreaterThan(-1)
  return index
}

describe('theme tokens', () => {
  const explicit = declarationsAfter(ruleLine(":root[data-theme='dark']"))
  const system = declarationsAfter(ruleLine(":root:not([data-theme='light'])"))

  it('declares the dark steps in both places', () => {
    expect(explicit.size).toBeGreaterThan(3)
    expect(system.size).toBeGreaterThan(3)
  })

  it('keeps every colour in the light block, as a light-dark() pair', () => {
    const light = declarationsAfter(ruleLine(':root {'))
    const paired = [...light].filter(([, value]) => value.startsWith('light-dark(')).map(([name]) => name)
    expect(paired.length).toBeGreaterThan(20)
    for (const name of paired) {
      expect(explicit.has(name), `${name} is written again in the explicit dark block`).toBe(false)
      expect(system.has(name), `${name} is written again in the system dark block`).toBe(false)
    }
    // Only steps and shadows stay dark-only: nothing there is a colour.
    for (const [name, value] of explicit) {
      expect(/^(oklch|rgb|#|color-mix)/.test(value), `${name} looks like a colour written in the dark block`).toBe(false)
    }
  })

  it('overrides the same tokens in both', () => {
    expect([...system.keys()].sort()).toEqual([...explicit.keys()].sort())
  })

  it('gives them the same values', () => {
    for (const [name, value] of explicit) {
      expect(system.get(name), `${name} differs between explicit and system dark`).toBe(value)
    }
  })

  it("gives the ink ladder's lightness the inks' own numbers", () => {
    // A tinted bullet stands at its step's lightness (D30, 2026-10-11), so a
    // tagged bullet can't drift from a plain one.
    const light = declarationsAfter(ruleLine(':root {'))
    for (const step of ['muted', 'faint', 'ghost']) {
      const ink = light.get(`--ink-${step}`) ?? ''
      const pair = /^light-dark\(oklch\((calc\(.+?\)\)|[\d.]+) [\d.]+ var\(--chrome-h\)\), oklch\(([\d.]+) /.exec(ink)
      expect(pair, `--ink-${step} is an oklch pair`).not.toBeNull()
      expect(light.get(`--ink-${step}-l`)).toBe(present(pair)[1])
      expect(explicit.get(`--ink-${step}-l`)).toBe(present(pair)[2])
    }
  })

  it('keeps the system block behind a prefers-color-scheme query', () => {
    // Without the guard the system palette would win over `:root` outright and
    // the app would be dark for everyone, in every setting.
    const before = TOKENS.slice(0, TOKENS.indexOf(":root:not([data-theme='light'])"))
    expect(before).toContain('@media (prefers-color-scheme: dark)')
  })

  it('lets an explicit choice beat the system setting', () => {
    // The system block excludes an explicit light choice; were it to match
    // `:root` unconditionally, picking Light on a dark desktop would do nothing.
    expect(TOKENS).toContain(":root:not([data-theme='light'])")
  })
})

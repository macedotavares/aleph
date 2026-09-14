// Keep the two dark palettes in step.
//
// A theme is chosen three ways: `:root` carries light, `[data-theme='dark']`
// carries an explicit choice, and a `prefers-color-scheme` block carries the
// system default. The last two describe the SAME palette but are necessarily
// written twice, because a media condition cannot join a selector list.
//
// Nothing about editing one of them makes you edit the other, and the result of
// getting it wrong is invisible in the theme you happen to be testing in: pick
// Dark from the menu and the app is right, leave it on Match system and one
// colour is stale. That is the kind of defect that survives review, so it fails
// here instead.
//
// If this test becomes a nuisance, the real fix is the CSS `light-dark()`
// function, which collapses both blocks into the light one. See the note in
// docs/design-system.md.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const TOKENS = readFileSync(resolve(import.meta.dirname, 'tokens.css'), 'utf8')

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

  it('declares a dark palette in both places', () => {
    expect(explicit.size).toBeGreaterThan(10)
    expect(system.size).toBeGreaterThan(10)
  })

  it('overrides the same tokens in both', () => {
    expect([...system.keys()].sort()).toEqual([...explicit.keys()].sort())
  })

  it('gives them the same values', () => {
    for (const [name, value] of explicit) {
      expect(system.get(name), `${name} differs between explicit and system dark`).toBe(value)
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

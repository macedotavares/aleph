// A floating surface is painted in ONE place, or this test fails.
//
// The app kept growing panels that hard-coded their own background, border
// and shadow — nine of them across three stylesheets, in three token names
// that all resolve to the same two colours. They drifted, and one of them
// (`.settings-popover`, 2026-09-24) ended up with no background at all: it
// rendered as bare text over the outline because the hand-maintained list it
// was supposed to join had never heard of it.
//
// Prose rules did not stop that. This does.
//
// `:where(.overlay-surface)` in primitives.css is the one place a floating
// surface gets painted. Everything below is a surface that still paints
// itself — the work-list for design-system D16. The list may SHRINK freely.
// It may not grow: adding a rule that declares both a background and a
// box-shadow fails this test, with instructions to use the floor instead.
//
// If you are here because the test failed: you added a hand-painted surface.
// Give the element `overlay-surface` and declare only what genuinely differs
// from the floor (usually nothing, sometimes a radius or a wider shadow).
// Adding your selector to the list below is the wrong fix unless you can say
// why the floor cannot serve it.

import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Resolved from the package root: vitest runs the renderer project under
// jsdom, where `import.meta.url` does not carry a usable filesystem path.
const STYLES = resolve(process.cwd(), 'src/styles')

/**
 * Every selector still allowed to paint its own floating surface.
 *
 * Shrinking this is design-system D16. Each entry is a debt, not a pattern.
 */
const ALLOWED = new Set([
  // The floor itself — the one place this is supposed to happen.
  ':where(.overlay-surface)',

  // --- D16 work-list: surfaces that still paint themselves -------------
  '.block-context-menu',
  '.mention-autocomplete',
  '.calendar-date-picker',
  '.search-clause-suggestions',
  '.global-search-modal',
  '.graph-tooltip',
  '.graph-controls',
  '.outliner-dnd-ghost',
  '.clone-edit-warning',
  '.workspace-setup-card',
  // An inline flow row that should never have been in a floating-surface
  // rule at all. Removing it is a visible change; see D16.
  '.property-tray, .app-menu',

  // --- not floating surfaces; they legitimately carry a shadow ---------
  // The drag drop-indicator is a line, not a panel.
  '.outliner-dnd-indicator',
  '.outliner-dnd-indicator.is-invalid',
  // A toggle knob: the shadow is the knob's lift, not a surface.
  '.graph-toggle-knob',
  // The sidebar is app chrome, always present, never floating.
  '.sidebar',
])

/** Rules declaring BOTH a background and a box-shadow — i.e. painting a surface. */
function paintedSurfaces(): Array<{ file: string; selector: string }> {
  const out: Array<{ file: string; selector: string }> = []
  for (const file of readdirSync(STYLES).filter(f => f.endsWith('.css')).sort()) {
    const css = readFileSync(join(STYLES, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1]!.split(/\s+/).join(' ').trim()
      const body = m[2]!
      if (!selector || selector.startsWith('@')) continue
      // `:focus` states raise an input; that is a state, not a surface.
      if (/:focus|:hover|:active/.test(selector)) continue
      const paints =
        /(^|;|\s)box-shadow\s*:/.test(body) && /(^|;|\s)background(-color)?\s*:/.test(body)
      if (paints) out.push({ file, selector })
    }
  }
  return out
}

describe('floating surfaces are painted in one place', () => {
  it('no new surface paints itself', () => {
    const found = paintedSurfaces()
    const unexpected = found.filter(r => !ALLOWED.has(r.selector))
    expect(
      unexpected.map(r => `${r.file}: ${r.selector}`),
      'A new rule paints its own floating surface. Give the element the ' +
        '`overlay-surface` class and declare only what differs from the floor ' +
        '(see primitives.css). Adding it to ALLOWED in this file is the wrong ' +
        'fix unless the floor genuinely cannot serve it.',
    ).toEqual([])
  })

  it('the allow-list has no dead entries', () => {
    // The mirror of the ratchet: once a surface is consolidated, its entry
    // has to go, or the list rots into the same fiction as the selector list
    // it replaced — which is the bug that started all of this.
    const found = new Set(paintedSurfaces().map(r => r.selector))
    const dead = [...ALLOWED].filter(s => !found.has(s))
    expect(dead, 'ALLOWED names selectors that no longer paint anything — delete them').toEqual([])
  })

  it('the floor exists and paints', () => {
    const css = readFileSync(join(STYLES, 'primitives.css'), 'utf8')
    expect(css).toMatch(/:where\(\.overlay-surface\)\s*\{/)
    const block = /:where\(\.overlay-surface\)\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    for (const prop of ['background', 'border', 'box-shadow', 'z-index']) {
      expect(block, `the floor must declare ${prop}`).toMatch(new RegExp(`${prop}\\s*:`))
    }
  })
})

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
// surface gets painted. The list below is everything still allowed to paint
// itself, and — this is the part worth keeping straight — most of it is NOT
// debt. An audit on 2026-09-24 checked all nine candidates property by
// property: four were genuine duplicates and are gone, two are not floating
// surfaces at all, and the rest differ on purpose (frosted glass, an
// inverted tooltip, a modal's deeper shadow).
//
// The list may SHRINK freely. It may not grow: adding a rule that declares
// both a background and a box-shadow fails this test, with instructions to
// use the floor instead.
//
// If you are here because the test failed: you added a hand-painted surface.
// Give the element `overlay-surface` and declare only what genuinely differs
// from the floor (usually nothing, sometimes a radius or a wider shadow).
// Adding your selector to the list below is the wrong fix unless you can say
// why the floor cannot serve it.

import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { present } from '@aleph/shared'

// Resolved from the package root: vitest runs the renderer project under
// jsdom, where `import.meta.url` does not carry a usable filesystem path.
const STYLES = resolve(process.cwd(), 'src/styles')

/**
 * Every selector still allowed to paint its own floating surface.
 *
 * Shrinking this is design-system D16. Each entry is a debt, not a pattern.
 */
const ALLOWED = new Set([
  // The floor itself — the one place a floating surface is defined.
  ':where(.overlay-surface)',

  // --- deliberately different, verified 2026-09-24 ---------------------
  // These are NOT debt. Each was checked property by property against the
  // floor and differs for a reason; consolidating them would change pixels.
  //
  // Frosted glass over live content, on the floor's own material since D38
  // (`--overlay-glass` + `--overlay-blur`); they stay off the floor for
  // geometry alone — one is anchored inside the graph, the other is a badge
  // beside a row — so neither can take its pop or its stacking.
  '.graph-controls',
  '.clone-edit-warning',
  // An INVERTED tooltip — dark on light, light on dark. Four of the five
  // floor properties would visibly change it. One rule since 2026-09-28 for
  // the app's tooltips (`TooltipLayer`) and the graph's (design-system D26).
  '.app-tooltip, .graph-tooltip',
  // A dragged row, not a panel: accent-tinted border, and the floor's
  // entry animation would re-fire as it moves.
  '.outliner-dnd-ghost',
  // A modal, lifted higher than a popover on purpose: `--shadow-lg`, not
  // `--shadow-md`. Its background/border/radius COULD take the floor, but
  // the floor also carries `aleph-pop` with a top-left origin, which on a
  // viewport-centred 560px dialog reads as a lurch in from the corner.
  // That is a design call, so it waits for one. See D16. Its material is
  // the floor's glass (D38), restated by hand.
  '.global-search-modal',
  // Quick capture's box (D74): a panel floating over other apps that holds
  // an outline row, so it can't take the floor's class, which marks a
  // popover that owns the keyboard (`KEYBOARD_OWNER`, canvasHooks.ts). Opaque
  // and with a dialog's shadow, both drawn by the page: the window is
  // see-through, and macOS's own shadow traced it with a jagged rim.
  '.capture-window',
  // The toast (D103): a notice that owns no keys. On the floor it would read
  // as a popover holding the keyboard (`KEYBOARD_OWNER`), and the focus
  // keeper would leave the caret lost during the reload it announces. The
  // floor's material and edge, restated, as the clone warning restates them.
  '.toast',
  // The floating text field (D136; the Map's search, 2026-11-18): frosted
  // glass anchored inside the map, as the graph's controls are inside the
  // graph; it stands there whenever the Map is open, so the floor's pop
  // would play at every open.
  '.input--floating',
  // The colour under the pointer in the tag colour picker (2026-11-17): a
  // preview that follows the pointer and owns no keys, as the toast owns
  // none; opaque, so the colour it shows reads true over the glass.
  '.tag-colour-tooltip',

  // --- real debt: not floating surfaces at all -------------------------
  // An in-flow card, 14px corners against the floor's 10px.
  '.workspace-setup-card',

  // --- not surfaces; they carry a shadow for another reason ------------
  // A drop indicator is a line.
  '.outliner-dnd-indicator',
  '.outliner-dnd-indicator.is-invalid',
  // A switch's knob: the shadow is the knob's lift.
  '.switch-knob',
  // A place on the Map (2026-11-18): a pin, a dot, the world's place you
  // picked; the shadow is the marker's ring and lift against the tiles.
  '.map-pin',
  '.map-dot',
  '.map-world-point',
  // The pencil's disc on your own tag colour: the shadow is its hairline ring.
  '.tag-swatches-edit',
  // A selected web link's pill: the shadow is the fill's ring around it (D132).
  ".auto-link[data-selected='true'], .web-link[data-selected='true']",
])
/** Rules declaring BOTH a background and a box-shadow — i.e. painting a surface. */
function paintedSurfaces(): Array<{ file: string; selector: string }> {
  const out: Array<{ file: string; selector: string }> = []
  for (const file of readdirSync(STYLES).filter(f => f.endsWith('.css')).sort()) {
    const css = readFileSync(join(STYLES, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = present(m[1]).split(/\s+/).join(' ').trim()
      const body = present(m[2])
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

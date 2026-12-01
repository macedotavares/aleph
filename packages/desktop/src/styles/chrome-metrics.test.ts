// The titlebar floats over the content, and the content scrolls underneath it.
//
// That only works while three separate numbers agree: the band's height, the
// padding that pushes the first row clear of it, and the scroll-padding that
// keeps the browser from parking a focused row behind it. They are derived
// from one variable on purpose — get them out of step and the failure is
// silent and intermittent. A row you arrow-key to lands under frosted glass,
// or the first line of the outline sits 8px too low and nobody can say why.
//
// jsdom performs no layout, so the honest assertion is on the source: that
// each of them still reads from `--chrome-band` / `--chrome-inset`, and that
// nothing has quietly restated the arithmetic.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync(resolve(import.meta.dirname, 'outliner.css'), 'utf8')
const GRAPH = readFileSync(resolve(import.meta.dirname, 'graph.css'), 'utf8')
const PRIMITIVES = readFileSync(resolve(import.meta.dirname, 'primitives.css'), 'utf8')
const PDF = readFileSync(resolve(import.meta.dirname, 'pdf-viewer.css'), 'utf8')

/** The body of the first rule whose selector line starts with `selector`. */
function rule(source: string, selector: string): string {
  const start = source.indexOf(`\n${selector} {`)
  expect(start, `still declares ${selector}`).toBeGreaterThan(-1)
  return source.slice(start, source.indexOf('\n}', start))
}

describe('window chrome metrics', () => {
  it('derives both chrome lengths from the titlebar height', () => {
    // On the root since 2026-10-05, so a view transition's pseudo-elements,
    // which hang from it, can clip at the band (U3b).
    const layout = rule(CSS, ':root')
    expect(layout).toMatch(/--chrome-band:\s*calc\(2 \* var\(--titlebar-top\) \+ var\(--titlebar-height\)\)/)
    expect(layout).toMatch(/--chrome-inset:\s*calc\(var\(--chrome-band\) \+ 8px\)/)
  })

  it('registers --chrome-inset, so JS reads a length and not a calc() string', () => {
    // src/lib/chrome.ts parseFloat()s this. Unregistered, the computed value
    // is the literal text and every consumer silently falls back.
    expect(CSS).toMatch(/@property --chrome-inset \{[^}]*syntax:\s*'<length>'/s)
  })

  it('centres the button row in the band', () => {
    // The traffic lights are placed on the band's centre line from the main
    // process. The row only shares that line while its top gap is the one
    // the band repeats below it.
    expect(rule(CSS, '.main-titlebar')).toMatch(/top:\s*var\(--titlebar-top\)/)
  })

  it('offsets the scroll container with padding, never a margin', () => {
    // A margin would put the offset OUTSIDE the scrollport, which clips
    // content at the bar's edge instead of letting it pass underneath —
    // leaving the frosted material with nothing to frost.
    const main = rule(CSS, '.app-main')
    expect(main).toMatch(/padding-top:\s*var\(--chrome-inset\)/)
    expect(main).toMatch(/height:\s*100vh/)
    expect(main).not.toMatch(/margin-top/)
  })

  it('keeps browser-driven scrolling clear of the band', () => {
    expect(rule(CSS, '.app-main')).toMatch(/scroll-padding-top:\s*var\(--chrome-inset\)/)
  })

  it('keeps the scrollbar track out of the chrome', () => {
    expect(rule(CSS, '.app-main::-webkit-scrollbar-track'))
      .toMatch(/margin-top:\s*var\(--chrome-band\)/)
  })

  it('draws the band from the sidebar to the window edge, with no mask', () => {
    // It used to run the full width, and had to: the band hung off the button
    // row, so it stopped at the sidebar AND 12px short of the right edge —
    // two seams in one surface. `position: fixed` is what fixed that and is
    // still the point. The left edge now lands on the sidebar because the
    // sidebar is a translucent material of its own, and a band drawn beneath
    // it shows through as a darker strip across its top.
    const band = rule(CSS, '.main-titlebar::before')
    expect(band).toMatch(/position:\s*fixed/)
    expect(band).toMatch(/left:\s*var\(--sidebar-width/)
    expect(band).toMatch(/right:\s*0/)
    expect(band).toMatch(/height:\s*var\(--chrome-band\)/)
    // The fade is what made the band's own edges ambiguous. One material.
    expect(band).not.toMatch(/mask-image/)
  })

  it('gives the band the whole window when the sidebar is gone', () => {
    expect(CSS).toContain('.app-layout--sidebar-hidden .main-titlebar::before')
  })

  it('stops the width-derived transitions while the edge is dragged', () => {
    // `--sidebar-width` changes on every mousemove. A transition on anything
    // derived from it restarts before it finishes, so the page's opaque layer
    // trails the sidebar and the gap shows as a band of the wrong colour.
    const start = CSS.indexOf('.app-layout--resizing::before')
    expect(start, 'outliner.css still declares .app-layout--resizing').toBeGreaterThan(-1)
    const block = CSS.slice(start, CSS.indexOf('}', start))
    expect(block).toMatch(/transition:\s*none/)
    for (const selector of ['.main-titlebar', '.main-titlebar::before', '.app-main']) {
      expect(block, `${selector} is covered`).toContain(`.app-layout--resizing ${selector}`)
    }
  })

  it('reveals the band only when something is under it', () => {
    expect(rule(CSS, '.main-titlebar::before')).toMatch(/opacity:\s*0/)
    expect(CSS).toContain(".main-titlebar[data-chrome='frosted']::before")
  })

  it('clears the graph controls of the band by tracking its height', () => {
    // .graph-controls is sealed inside .graph-view's stacking context, so
    // physical clearance is the only thing keeping it out from under the bar.
    expect(rule(GRAPH, '.graph-controls')).toMatch(/top:\s*calc\(var\(--chrome-band\) \+ 12px\)/)
  })

  // Off the Mac the window's controls stand at its top right, as tall as the
  // band (design-system D143, `windowControls`): what stands in that corner
  // keeps clear of them, by the measures the overlay gives the page, which
  // are 0 on the Mac.
  it('keeps the top right clear of the window’s controls off the Mac', () => {
    const root = rule(CSS, ':root')
    expect(root).toMatch(/--window-controls-width:\s*calc\(100vw - env\(titlebar-area-x, 0px\) - env\(titlebar-area-width, 100vw\)\)/)
    expect(root).toMatch(/--window-controls-height:\s*env\(titlebar-area-height, 0px\)/)
    expect(rule(CSS, '.main-titlebar')).toMatch(/right:\s*calc\(12px \+ var\(--window-controls-width\)\)/)
    expect(rule(CSS, '.side-pane-bar')).toMatch(/padding:[^;]*var\(--window-controls-width\)/)
    expect(rule(CSS, '.attachment-lightbox-close')).toMatch(/right:\s*calc\(12px \+ var\(--window-controls-width\)\)/)
    expect(rule(PDF, '.pdf-viewer')).toMatch(/height:\s*calc\(100vh - 48px - 2 \* var\(--window-controls-height\)\)/)
  })

  it('makes room for traffic lights on the Mac alone', () => {
    // The sidebar's strip and a hidden sidebar's gap are the lights'; off
    // the Mac the strip only centres the 32px switcher on the band's line.
    const offMac = ":root[data-window-controls]:not([data-window-controls='lights'])"
    expect(rule(CSS, `${offMac} .sidebar-titlebar`)).toMatch(/height:\s*calc\(\(var\(--chrome-band\) - 32px\) \/ 2\)/)
    expect(rule(CSS, `${offMac} .app-layout--sidebar-hidden .main-traffic-gap`)).toMatch(/width:\s*0;/)
    expect(rule(PRIMITIVES, `${offMac} .settings-pane-nav > .settings-pane-titlebar`)).toMatch(/height:\s*calc\(\(var\(--chrome-band\) - 2px - 32px\) \/ 2\)/)
  })
})

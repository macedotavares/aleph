// Keep the outline row's first-line furniture derived, not eyeballed.
//
// Tag pills and the reference-count badge are fixed 20px boxes that have to
// sit centred on a row's FIRST text line — not on the row, which grows when
// the text wraps. Their offsets were once written as a literal 4px, correct
// for the 24px line box a row had at the time. The type scale later moved to
// 13px, the line box to 19.5px, and every badge and pill in the outline hung
// 2.25px low. Nothing failed, because nothing was checking.
//
// So the offsets now derive from `--row-first-line-center`, and this holds
// them there. It is a source-level check on purpose: jsdom performs no layout,
// so the only honest thing to assert is that the arithmetic stayed shared.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const CSS = readFileSync(resolve(import.meta.dirname, 'outliner.css'), 'utf8')
// primitives.css loads AFTER outliner.css, so what it says about a shared
// element is what the screen shows.
const PRIMITIVES = readFileSync(resolve(import.meta.dirname, 'primitives.css'), 'utf8')

/** The body of the first rule whose selector line starts with `selector`. */
function rule(selector: string, css: string = CSS): string {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `the stylesheet still declares ${selector}`).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('\n}', start))
}

describe('outline row metrics', () => {
  it('derives the first-line centre from the type scale', () => {
    const row = rule('.outline-item-row')
    expect(row).toContain('--row-first-line-center')
    // Both halves must come from tokens. A literal here is the original bug.
    expect(row).toContain('var(--type-body-size)')
    expect(row).toContain('var(--type-body-leading)')
  })

  it('offsets the reference badge from that value, not a constant', () => {
    const badge = rule('.block-reference-count')
    expect(badge).toMatch(/margin-top:\s*calc\(\s*var\(--row-first-line-center\)/)
    expect(badge).toMatch(/height:\s*20px/)
  })

  it('offsets the tag pills from the same value', () => {
    const tags = rule('.block-tags')
    expect(tags).toMatch(/padding:\s*calc\(\s*var\(--row-first-line-center\)/)
  })

  it('keeps the editor and the pill widget on one set of metrics', () => {
    // `.pill-widget` stands in for the editor while a row is in pill mode, so
    // a row that swaps between them must not shift its text by a pixel.
    for (const selector of ['.block-editor-input', '.pill-widget']) {
      const body = rule(selector)
      expect(body, `${selector} names the shared leading`).toContain(
        'line-height: var(--type-body-leading)',
      )
      expect(body, `${selector} names the shared padding`).toContain(
        'padding: var(--row-text-pad) 0',
      )
    }
  })

  it('derives the badge offset in the rule that actually wins', () => {
    // The badge is pulled out of the flex flow in primitives.css, which loads
    // last. That rule owned a separate hard-coded 4px, so fixing only the
    // in-flow margin in outliner.css moved nothing on screen — and the two
    // offsets stacked. Both must derive, and the out-of-flow rule must zero
    // the margin it no longer uses.
    const placed = rule('.outline-item-row > .block-reference-count', PRIMITIVES)
    expect(placed).toContain('position: absolute')
    expect(placed).toMatch(/top:\s*calc\(\s*var\(--row-first-line-center\)/)
    expect(placed).toMatch(/margin-top:\s*0/)
  })

  it('sizes the badge and the tag pills alike', () => {
    // They sit in the same column; a mismatch reads as a wobble down the page.
    expect(rule('.block-tag')).toMatch(/height:\s*20px/)
    expect(rule('.block-reference-count')).toMatch(/height:\s*20px/)
  })
})

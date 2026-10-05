// What the drag ghost says it is carrying.
//
// The ghost that follows the cursor during an outline drag takes its text from
// the row being dragged. A row keeps that text in `.block-editor-input` — until
// it is a pill, when `PillWidget` renders in the editor's place. Clones and
// property values are pills at rest, so reading only the editor returned
// nothing for precisely the rows people drag most, and the ghost travelled
// under the cursor as a bare bullet with no hint of what was in flight.
//
// The same two lines had been copied to three call sites, so the defect was
// there three times over. They now share one helper, and these hold it.

import { describe, expect, it } from 'vitest'
import { rowLabel } from './useOutlinerDnD.js'

/** A row element built from markup, as the outliner would render it. */
function row(html: string): HTMLElement {
  const el = document.createElement('div')
  el.className = 'outline-item-row'
  el.innerHTML = html
  return el
}

describe('drag ghost label', () => {
  it('reads a plain row from its editor', () => {
    expect(rowLabel(row('<div class="block-editor-input">Varatojo</div>'))).toBe('Varatojo')
  })

  it('reads a pill row, which has no editor at all', () => {
    // The reported bug: dragging a clone showed an empty ghost.
    const pill = row(
      '<div class="pill-widget"><span class="caret-slot" data-caret-slot=""></span>' +
        '<span class="clone-pill">isto vai ser um clone</span></div>',
    )
    expect(rowLabel(pill)).toBe('isto vai ser um clone')
  })

  it('ignores the caret slots, which carry no text', () => {
    const pill = row(
      '<div class="pill-widget"><span class="caret-slot" data-caret-slot=""></span>' +
        '<span class="clone-pill">Varatojo</span>' +
        '<span class="caret-slot" data-caret-slot=""></span></div>',
    )
    expect(rowLabel(pill)).toBe('Varatojo')
  })

  it('trims the whitespace a contentEditable leaves behind', () => {
    expect(rowLabel(row('<div class="block-editor-input">\n  spaced  \n</div>'))).toBe('spaced')
  })

  it('caps a long row so the ghost stays a ghost', () => {
    const long = 'x'.repeat(200)
    expect(rowLabel(row(`<div class="block-editor-input">${long}</div>`))).toHaveLength(80)
  })

  it('keeps the ghost box open for a row with no text yet', () => {
    // A space, not an empty string: an empty label collapses the ghost to the
    // bullet alone, which is the very thing that looked broken.
    expect(rowLabel(row('<div class="block-editor-input"></div>'))).toBe(' ')
    expect(rowLabel(row('<div class="pill-widget"></div>'))).toBe(' ')
  })

  it('survives a row that is missing entirely', () => {
    // The multi-select path indexes into a filtered array, which can be empty.
    expect(rowLabel(undefined)).toBe(' ')
    expect(rowLabel(row('<div class="something-else">nope</div>'))).toBe(' ')
  })
})

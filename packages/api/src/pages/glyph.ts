// The look's drawings as markup (`@aleph/look/glyphs`). Each is hidden from a screen reader,
// which reads the words beside it.

import { CHECK, CHEVRON, GLOBE, GLYPHS, TAG_BOX, type GlyphName, type Shape } from '@aleph/look/glyphs'
import type { PublishedBlock } from '@aleph/shared'
import { html, type Html } from './html.js'
import { colorsByTag, type Tints } from './tint-sets.js'
import * as words from './words.js'

function shapeHtml(shape: Shape): Html {
  const line = shape.stroke === true ? html` fill="none" stroke="currentColor" stroke-linecap="round"` : ''
  switch (shape.el) {
    case 'path':
      return html`<path${line}${shape.transform === undefined ? '' : html` transform="${shape.transform}"`} d="${shape.d}" />`
    case 'circle':
      return html`<circle${line} cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" />`
    case 'rect': {
      const { x, y, width, height, rx, transform } = shape
      const more = html`${rx === undefined ? '' : html` rx="${rx}"`}${transform === undefined ? '' : html` transform="${transform}"`}`
      return html`<rect${line} x="${x}" y="${y}" width="${width}" height="${height}" ${more} />`
    }
  }
}

/** A bullet's or a property's glyph, in its box of 16. */
export const glyphHtml = (name: GlyphName): Html =>
  html`<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${GLYPHS[name].map(shapeHtml)}</svg>`

/** A drawing at the size of the text it stands in. */
const inText = (name: string, box: string, shapes: readonly Shape[]): Html =>
  html`<svg class="${name}" width="1em" height="1em" viewBox="${box}" fill="currentColor" aria-hidden="true">${shapes.map(shapeHtml)}</svg>`

export const globeHtml = inText('web-link-globe', '0 0 16 16', [{ el: 'path', d: GLOBE }])
export const chevronHtml = inText('icon disclosure-toggle-icon', '0 0 12 12', [{ el: 'path', d: CHEVRON }])

/** A tag's chip, in its colour when it has one. The space before it is the gap between it and what it follows. */
const chipHtml = (tag: string, tint: string): Html =>
  html` <span class="block-tag${tint}">${inText('icon block-tag-icon', TAG_BOX, GLYPHS.tag)}<span class="block-tag-name">${tag}</span></span>`

/** The chips of a node's tags, in their order. */
export function chipsHtml(block: PublishedBlock, tints: Tints): Html[] {
  const colors = colorsByTag(block)
  return (block.tags ?? []).map((tag) => {
    const color = colors.get(tag)
    return chipHtml(tag, color === undefined ? '' : tints.of([color]))
  })
}

/** A task's box, or a yes or no property's, which a reader can't change. */
export function boxHtml(done: boolean, says: { yes: string; no: string } = { yes: words.DONE, no: words.NOT_DONE }): Html {
  const check = inText('icon task-checkbox-check', '0 0 12 12', [{ el: 'path', d: CHECK }])
  return html`<span class="task-checkbox${done ? ' is-done' : ''}" role="img" aria-label="${done ? says.yes : says.no}">${check}</span>`
}

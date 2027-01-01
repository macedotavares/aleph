// The Properties of a node or of a row, as the app's table shows them: a glyph by the first
// value's type, the name as its author wrote it, and dates and yes or no in words.

import { contentToPlainText, dateBlockLabel, fieldValueLabel, type PublishedProperty, type PublishedValue } from '@aleph/shared'
import { GLYPHS, type GlyphName } from '@aleph/look/glyphs'
import { boxHtml, chevronHtml, glyphHtml } from './glyph.js'
import { html, type Html } from './html.js'
import { inlineHtml } from './inline.js'
import * as words from './words.js'

export type Link = (id: string) => string | null

/** A value that is a published node links to its page. Any other is read as a block's text is. */
function valueHtml(value: PublishedValue, link: Link): Html | string {
  const path = value.refBlockId === undefined ? null : link(value.refBlockId)
  if (path !== null) return html`<a class="inline-link" href="${path}">${contentToPlainText(value.raw)}</a>`
  if (value.type === 'boolean') return boxHtml(value.raw.trim() === 'true', { yes: words.YES, no: words.NO })
  // A property with no type of its own holds a date as its file does, `<2026-10-08 Thu>`, which the app shows in words too.
  return value.type === 'date' ? fieldValueLabel('date', value.raw) : (dateBlockLabel(value.raw) ?? inlineHtml(value.raw, link))
}

function glyphOf(property: PublishedProperty): GlyphName {
  const [first] = property.values
  if (first?.type === 'free' && dateBlockLabel(first.raw) !== null) return 'field-date'
  const name = `field-${first?.type ?? 'free'}`
  return Object.hasOwn(GLYPHS, name) ? (name as GlyphName) : 'field-free'
}

export function propertiesHtml(properties: readonly PublishedProperty[], link: Link): Html | '' {
  if (properties.length === 0) return ''
  const listed = properties.map(
    (property) =>
      html`<div class="property-table-row">
        <dt class="property-table-key">${glyphHtml(glyphOf(property))}${property.name}</dt>
        ${property.values.map((value) => html`<dd class="property-table-values">${valueHtml(value, link)}</dd>`)}
      </div>`,
  )
  return html`<div class="outline-item block-properties-item">
    <details open>
      <summary class="disclosure-toggle">${chevronHtml}<span class="disclosure-toggle-label">${words.PROPERTIES}</span></summary>
      <dl class="property-table">${listed}</dl>
    </details>
  </div>`
}

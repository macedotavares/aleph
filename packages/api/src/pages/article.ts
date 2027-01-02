// A node and its rows as a page shows them. The instance writes it for a published node, and the
// page that unlocks a private link builds it in the browser (`unlock/`), so nothing here needs Node.

import { CODE_KIND, QUOTE_KIND, type PublishedBlock } from '@aleph/shared'
import { boxHtml, chipsHtml } from './glyph.js'
import { html, type Html } from './html.js'
import { inlineHtml, type Link } from './inline.js'
import { nameOf, yearUnder } from './name.js'
import { propertiesHtml } from './properties.js'
import { marksOf, rowHtml, type Drawing, type Placed } from './row.js'
import { rowColors, type Tints } from './tint-sets.js'
import * as words from './words.js'

/** How many nodes a page shows, the most a tree gives. The rest are on the pages its links lead to. */
export const MOST_NODES = 1000
/** A page with more rows than this lets the browser skip the ones out of view. */
const LONG = 200

/** What a link to `block` adds to its class. The neutral colour lends a link none, as in the app (D52 of docs/design-system.md). */
export function linkTint(block: PublishedBlock, tints: Tints): string {
  const tint = tints.of(rowColors(block).filter((color) => color !== 'neutral'))
  return tint === '' ? '' : ` tag-tinted${tint}`
}

/** The node itself, over its rows: the title in the element of its kind, its note, its tags and its Properties. */
function headHtml(block: PublishedBlock, link: Link, tints: Tints): Html {
  const { icon, task, note, tags = [], properties = [] } = block
  const header = block.code_header === undefined ? '' : html` data-header="${block.code_header}"`
  const title =
    block.kind === CODE_KIND
      ? html`<pre class="hoist-title" data-code${header}>${block.content}</pre>`
      : block.kind === QUOTE_KIND
        ? html`<blockquote class="hoist-title">${inlineHtml(block.content, link)}</blockquote>`
        : html`<h1 class="hoist-title">${nameOf(block) ?? inlineHtml(block.content, link)}</h1>`
  const box = task === undefined ? '' : boxHtml(task === 'done')
  const sign = icon === undefined ? '' : html`<span class="title-icon-static"><span class="node-icon node-icon--title">${icon}</span></span>`
  return html`<div class="hoist-title-morph${marksOf(block)}">${box}${sign}${title}</div>
    ${note === undefined ? '' : html`<p class="block-note block-note--title">${note}</p>`}
    ${tags.length === 0 ? '' : html`<div class="hoist-title-tags">${chipsHtml(block, tints)}</div>`} ${propertiesHtml(properties, link)}`
}

/** What a page of `block` is called in the browser's bar. */
export function titleOf(block: PublishedBlock, fallback: string): string {
  const text = words.cutText(nameOf(block) ?? block.content)
  return text.trim() === '' ? fallback : text
}

/** The author's name, kept apart from the handle it stands beside whatever its script, and the handle. */
export const authorHtml = (name: string | undefined, handle: string): Html | string => (name === undefined ? handle : html`<bdi>${name}</bdi> (${handle})`)

/** Where the links between the pages of a node with more rows than one holds lead, null for a link the page has no use for. */
export interface Around {
  next: string | null
  first: string | null
}

function aroundHtml({ next, first }: Around): Html | '' {
  if (next === null && first === null) return ''
  const link = (to: string | null, says: string) => (to === null ? '' : html`<a class="inline-link" href="${to}">${says}</a>`)
  return html`<p class="rows-pages">${link(next, words.NEXT_ROWS)} ${link(first, words.FIRST_ROWS)}</p>`
}

export function articleHtml(node: PublishedBlock, { rows, drawn }: Pick<Placed, 'rows' | 'drawn'>, drawing: Drawing, around: Around): Html {
  const year = yearUnder(node)
  const listed = rows.map((row) => rowHtml(row, drawing, year))
  return html`<article>
    ${headHtml(node, drawing.link, drawing.tints)}
    ${listed.length === 0
      ? ''
      : html`<ul class="outline${drawn > LONG ? ' is-long' : ''}">
          ${listed}
        </ul>`}
    ${aroundHtml(around)}
  </article>`
}

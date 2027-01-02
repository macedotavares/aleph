// A row of the page, with the app's class names (docs/plans/published-page.md, step 5). The
// app draws a row with `OutlineItem`, whose hooks and editable text no server can run, so the
// page writes the same places itself: a genuine exception to rule 10 of CLAUDE.md, since the
// page is another layer's renderer.
//
// A row folds with no script: its children and properties stand in a `<details>` whose
// summary lies on the bullet, and everything is open when the page is.

import { CODE_KIND, QUOTE_KIND, type PublishedBlock, type SignedBlock } from '@aleph/shared'
import { boxHtml, chipsHtml, glyphHtml } from './glyph.js'
import { html, type Html } from './html.js'
import { inlineHtml, type Link } from './inline.js'
import { nameOf, yearUnder, type Year } from './name.js'
import { propertiesHtml } from './properties.js'
import { rowColors, type Tints } from './tint-sets.js'
import * as words from './words.js'

/** A row at one of its places, with the rows drawn under it there. */
export interface PlacedRow {
  block: PublishedBlock
  under: PlacedRow[]
  /** The ids it lists that the page doesn't draw under it: private ones, and those past the page's limit. */
  left: string[]
  /** "1/3", where the row's children are tasks and none is missing. */
  count: string | null
}

export interface Placed {
  rows: PlacedRow[]
  /** The nodes the page draws under more than one row. */
  repeated: ReadonlySet<string>
  /** How many rows are drawn. */
  drawn: number
  /** The place among the node's own rows of the first one the limit left out, or null. */
  next: number | null
}

/** What every row of a page is drawn with. */
export interface Drawing {
  repeated: ReadonlySet<string>
  link: Link
  tints: Tints
  /** The address of a row's own page, when some of what is under it is published and isn't drawn. */
  more: (row: PlacedRow) => string | null
}

function countOf(block: PublishedBlock, byId: ReadonlyMap<string, PublishedBlock>): string | null {
  const children = (block.children ?? []).map((id) => byId.get(id))
  if (children.includes(undefined)) return null
  const tasks = children.filter((child) => child?.task !== undefined)
  return tasks.length === 0 ? null : `${tasks.filter((child) => child?.task === 'done').length}/${tasks.length}`
}

/** The rows under the first of `blocks` after its first `from`, each at every place that lists it and never inside itself, `most` in all. */
export function placeRows(blocks: ReadonlyArray<Pick<SignedBlock, 'block'>>, { most, from }: { most: number; from: number }): Placed {
  const byId = new Map(blocks.map(({ block }) => [block.id, block]))
  /** The rows each node is drawn under: a node stands at two places when two rows list it, and what is under it is where it was. */
  const holders = new Map<string, Set<string>>()
  let drawn = 0
  const place = (row: PublishedBlock, holder: string, above: ReadonlySet<string>): PlacedRow => {
    drawn += 1
    const by = holders.get(row.id) ?? new Set()
    holders.set(row.id, by.add(holder))
    const inside = new Set([...above, row.id])
    const under: PlacedRow[] = []
    const left: string[] = []
    for (const id of row.children ?? []) {
      if (inside.has(id)) continue
      const child = byId.get(id)
      if (child === undefined || drawn >= most) left.push(id)
      else under.push(place(child, row.id, inside))
    }
    return { block: row, under, left, count: countOf(row, byId) }
  }
  const rows: PlacedRow[] = []
  let next: number | null = null
  const node = blocks[0]?.block
  // Counted as `services/block-tree.ts` counts them: each once, and never the node itself.
  const own = [...new Set(node?.children)].filter((id) => id !== node?.id)
  for (const [at, id] of own.entries()) {
    const row = at < from ? undefined : byId.get(id)
    if (node === undefined || row === undefined) continue
    if (drawn >= most) {
      next = at
      break
    }
    rows.push(place(row, node.id, new Set([node.id])))
  }
  const repeated = new Set([...holders].filter(([, by]) => by.size > 1).map(([id]) => id))
  return { rows, repeated, drawn, next }
}

/** A row's own text in the element of its kind. */
function textHtml(block: PublishedBlock, name: string | null, count: string | null, link: Link): Html {
  if (block.kind === CODE_KIND) {
    const header = block.code_header === undefined ? '' : html` data-header="${block.code_header}"`
    return html`<pre class="block-editor-input" data-code${header}>${block.content}</pre>`
  }
  const text = html`${name ?? inlineHtml(block.content, link)}${count === null ? '' : html`<span class="task-count">${count}</span>`}`
  return block.kind === QUOTE_KIND ? html`<blockquote class="block-editor-input">${text}</blockquote>` : html`<span class="block-editor-input">${text}</span>`
}

function bulletHtml({ kind, id }: PublishedBlock, repeated: ReadonlySet<string>, tinted: string): Html {
  const line = kind === 'search' || kind === 'formula'
  const glyph = glyphHtml(line ? kind : repeated.has(id) ? 'diamond' : 'dot')
  return html`<span class="outline-item-toggle${tinted}"><span class="outline-item-bullet${line ? ' is-line' : ''}">${glyph}</span></span>`
}

/** What a row's task and kind add to its class. */
export const marksOf = ({ task, kind }: PublishedBlock): string =>
  [
    task === undefined ? '' : ' has-task',
    task === 'done' ? ' is-task-done' : '',
    kind === CODE_KIND ? ' is-code-block' : '',
    kind === QUOTE_KIND ? ' is-quote-block' : '',
  ].join('')

/** A row and what is under it. `year` says how a month or a day names itself here. */
export function rowHtml(placed: PlacedRow, drawing: Drawing, year: Year): Html {
  const { block, under, count } = placed
  const { repeated, link, tints } = drawing
  const name = nameOf(block, year)
  const tint = tints.of(rowColors(block))
  /** What the bullet and the disc behind it add to their class. */
  const tinted = tint === '' ? '' : ` tag-tinted${tint}`
  const { tags = [], icon, task, note, properties = [] } = block
  const row = html`<div class="outline-item-row${marksOf(block)}">
    ${bulletHtml(block, repeated, tinted)}${task === undefined ? '' : boxHtml(task === 'done')}${icon === undefined
      ? ''
      : html`<span class="node-icon node-icon--row">${icon}</span>`}
    <div class="block-title-cell${block.kind === CODE_KIND ? '' : ' is-text'}${tags.length === 0 ? '' : ' has-inline-tags'}">
      ${textHtml(block, name, count, link)}${tags.length === 0 ? '' : html`<span class="block-tags-inline">${chipsHtml(block, tints)}</span>`}
    </div>
    ${note === undefined ? '' : html`<p class="block-note block-note--row">${note}</p>`}
  </div>`
  const rows = under.map((child) => rowHtml(child, drawing, yearUnder(block)))
  const more = drawing.more(placed)
  const list =
    rows.length === 0 && more === null
      ? ''
      : html`<ul class="outline-item-children">
          ${rows}${more === null ? '' : html`<li class="rows-left"><a class="inline-link" href="${more}">${words.OPEN_TO_SEE}</a></li>`}
        </ul>`
  const held =
    properties.length === 0 && list === ''
      ? ''
      : html`<details open>
          <summary${tinted === '' ? '' : html` class="${tinted.trim()}"`} aria-label="${words.under(name ?? words.cutText(block.content))}"></summary>
          ${propertiesHtml(properties, link)}${list}
        </details>`
  return html`<li class="outline-item">${row}${held}</li>`
}

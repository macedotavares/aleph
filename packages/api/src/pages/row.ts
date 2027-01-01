// A row of the page, with the app's class names (docs/plans/published-page.md, step 5). The
// app draws a row with `OutlineItem`, whose hooks and editable text no server can run, so the
// page writes the same places itself: a genuine exception to rule 10 of CLAUDE.md, since the
// page is another layer's renderer.
//
// A row folds with no script: its children and properties stand in a `<details>` whose
// summary lies on the bullet, and everything is open when the page is.

import { CODE_KIND, QUOTE_KIND, type PublishedBlock, type SignedBlock } from '@aleph/shared'
import { boxHtml, chipHtml, glyphHtml } from './glyph.js'
import { html, type Html } from './html.js'
import { inlineHtml } from './inline.js'
import { propertiesHtml, type Link } from './properties.js'
import * as words from './words.js'

/** A row at one of its places, with the rows drawn under it there. */
export interface PlacedRow {
  block: PublishedBlock
  under: PlacedRow[]
  /** "1/3", where the row's children are tasks and none is missing. */
  count: string | null
}

export interface Placed {
  rows: PlacedRow[]
  /** The nodes the page draws under more than one row. */
  repeated: ReadonlySet<string>
  /** How many rows are drawn, and whether some were left out. */
  drawn: number
  cut: boolean
}

function countOf(block: PublishedBlock, byId: ReadonlyMap<string, PublishedBlock>): string | null {
  const children = (block.children ?? []).map((id) => byId.get(id))
  if (children.includes(undefined)) return null
  const tasks = children.filter((child) => child?.task !== undefined)
  return tasks.length === 0 ? null : `${tasks.filter((child) => child?.task === 'done').length}/${tasks.length}`
}

/** The rows under the first of `blocks`, each at every place that lists it and never inside itself, `most` in all. */
export function placeRows(blocks: readonly SignedBlock[], most: number): Placed {
  const byId = new Map(blocks.map(({ block }) => [block.id, block]))
  /** The rows each node is drawn under: a node stands at two places when two rows list it, and what is under it is where it was. */
  const holders = new Map<string, Set<string>>()
  let drawn = 0
  let cut = false
  const under = (block: PublishedBlock, above: ReadonlySet<string>): PlacedRow[] =>
    (block.children ?? []).flatMap((id) => {
      const row = byId.get(id)
      if (row === undefined || above.has(id)) return []
      if (drawn >= most) {
        cut = true
        return []
      }
      drawn += 1
      const by = holders.get(id) ?? new Set()
      holders.set(id, by.add(block.id))
      return [{ block: row, under: under(row, new Set([...above, id])), count: countOf(row, byId) }]
    })
  const [node] = blocks
  const rows = node === undefined ? [] : under(node.block, new Set([node.block.id]))
  const repeated = new Set([...holders].filter(([, by]) => by.size > 1).map(([id]) => id))
  return { rows, repeated, drawn, cut }
}

/** A row's own text in the element of its kind. */
function textHtml(block: PublishedBlock, count: string | null, link: Link): Html {
  if (block.kind === CODE_KIND) {
    const header = block.code_header === undefined ? '' : html` data-header="${block.code_header}"`
    return html`<pre class="block-editor-input" data-code${header}>${block.content}</pre>`
  }
  const text = html`${inlineHtml(block.content, link)}${count === null ? '' : html`<span class="task-count">${count}</span>`}`
  return block.kind === QUOTE_KIND ? html`<blockquote class="block-editor-input">${text}</blockquote>` : html`<span class="block-editor-input">${text}</span>`
}

function bulletHtml({ kind, id }: PublishedBlock, repeated: ReadonlySet<string>): Html {
  const line = kind === 'search' || kind === 'formula'
  const glyph = glyphHtml(line ? kind : repeated.has(id) ? 'diamond' : 'dot')
  return html`<span class="outline-item-toggle"><span class="outline-item-bullet${line ? ' is-line' : ''}">${glyph}</span></span>`
}

/** What a row's task and kind add to its class. */
export const marksOf = ({ task, kind }: PublishedBlock): string =>
  [
    task === undefined ? '' : ' has-task',
    task === 'done' ? ' is-task-done' : '',
    kind === CODE_KIND ? ' is-code-block' : '',
    kind === QUOTE_KIND ? ' is-quote-block' : '',
  ].join('')

export function rowHtml({ block, under, count }: PlacedRow, repeated: ReadonlySet<string>, link: Link): Html {
  const { tags = [], icon, task, note, properties = [] } = block
  const row = html`<div class="outline-item-row${marksOf(block)}">
    ${bulletHtml(block, repeated)}${task === undefined ? '' : boxHtml(task === 'done')}${icon === undefined
      ? ''
      : html`<span class="node-icon node-icon--row">${icon}</span>`}
    <div class="block-title-cell${block.kind === CODE_KIND ? '' : ' is-text'}${tags.length === 0 ? '' : ' has-inline-tags'}">
      ${textHtml(block, count, link)}${tags.length === 0 ? '' : html`<span class="block-tags-inline">${tags.map(chipHtml)}</span>`}
    </div>
    ${note === undefined ? '' : html`<p class="block-note block-note--row">${note}</p>`}
  </div>`
  const rows = under.map((child) => rowHtml(child, repeated, link))
  const list =
    rows.length === 0
      ? ''
      : html`<ul class="outline-item-children">
          ${rows}
        </ul>`
  const held =
    properties.length === 0 && rows.length === 0
      ? ''
      : html`<details open>
          <summary aria-label="${words.under(words.cutText(block.content))}"></summary>
          ${propertiesHtml(properties, link)}${list}
        </details>`
  return html`<li class="outline-item">${row}${held}</li>`
}

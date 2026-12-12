// What semantic search indexes: one document per block written in full,
// under four variants, with the rules that leave blocks out
// (docs/plans/s1-semantic-evaluation.md). S1's evaluation picks a variant
// and a set of rules; S2 indexes with them.

import { flattenOrgLabel } from '@aleph/org'
import { ANCHOR_BLOCK_IDS,
  CODE_KIND,
  DAYS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  calendarLabel, present } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { liveAmong, liveBlocks } from './library-filing.js'
import { firstLiveFieldHolder, hasRowSql, inFieldSql } from './node-places.js'
import { canonicalParents, pageParentsOf } from './ancestor-paths.js'
import { blockLabel } from './code-blocks.js'

/**
 * The version of what a document says. A store made under another version
 * checks every vector (EA9, docs/plans/ea9-semantic-index-by-change.md, §2):
 * bump it with any change to what `documentText` writes for a block, which
 * `semantic-documents.test.ts` notices. 2: the pages above a row under a
 * typed value run through the node whose field holds it.
 */
export const DOCUMENTS_VERSION = 2

/** A row's text as meaning reads it: a code block's whole code (C3), any other row's heading. */
function textOf(row: { content: string; kind: string | null }): string {
  return row.kind === CODE_KIND ? row.content : flattenOrgLabel(row.content)
}

export interface SemanticDocument {
  blockId: string
  /** The heading, links flattened to their labels. */
  heading: string
  note: string
  /**
   * The headings above the block's canonical place, nearest first: its
   * parent and grandparent. A node with no row of its own is a parent
   * through its first live holder, and its holder is the next. Anchors,
   * calendar years and months are left out; a day reads as its name
   * ("Friday, 25 September").
   */
  path: string[]
  tags: string[]
  fields: Array<{ key: string; values: string[] }>
  /**
   * The text of every row under the block, in outline order: long content
   * in Aleph is an outline, since a note is one line. Collected only when
   * asked for (the `subtree` variant); empty otherwise.
   */
  rows: string[]
  /** The rules that would leave this block out; empty when none. */
  excludedBy: ExclusionRule[]
}

/**
 * - `text`: heading and note.
 * - `path`: the same, under its parent and grandparent.
 * - `fields`: the same, with its tags and field values.
 * - `full`: path and fields together.
 * - `subtree`: heading and note, then every row under the block, so a node
 *   holds its whole outline (where a model's window starts to matter).
 */
export type DocumentVariant = 'text' | 'path' | 'fields' | 'full' | 'subtree'

/**
 * - `anchor`: Home, the Library, Calendar and the other fixed sections.
 * - `calendar`: a calendar year, month or day.
 * - `container`: a block whose kind makes it structure (`Fields`,
 *   `Template`, `Options`). A search node keeps its place: its title names
 *   what it finds.
 * - `schema`: a tag, a field or anything else under Tags or Properties.
 * - `no-letters`: nothing in it is a letter ("...", "2", "?!").
 * - `bare-container`: two words at most, no note, no tag or field, with
 *   children ("Ingredientes", "Riscos"): its rows say what it holds. A
 *   tagged block ("Mike", #pessoa) is a node, whatever its length.
 */
type ExclusionRule = 'anchor' | 'calendar' | 'container' | 'schema' | 'no-letters' | 'bare-container'

const STRUCTURE_KINDS = new Set(['fields', 'template', 'options'])
const LETTER = /\p{L}/u

/** A block's own row as its document reads it. */
interface DocumentRow {
  id: string
  content: string
  note: string
  kind: string | null
  has_children: number
}

/**
 * The blocks written in full: out of the trash and placed. What the outline
 * holds (`liveBlocks`) keeps them: the rows of a block in the Trash go with
 * it, though the Trash names it alone.
 */
const DOCUMENT_ROWS = `
  SELECT b.id, b.content, b.note, b.kind,
         EXISTS(SELECT 1 FROM placements c WHERE c.parent_id = b.id) AS has_children
    FROM blocks b
   WHERE b.id NOT IN (SELECT block_id FROM trash)
     AND EXISTS(SELECT 1 FROM placements p WHERE p.block_id = b.id)`

/**
 * The row of a node that lives in a field, with no row of its own (a typed
 * value), as a path reads it: out of the Trash, and not a document.
 */
function valueNodeRow(db: Ctx['db'], id: string): DocumentRow | undefined {
  return statement(
    db,
    `SELECT b.id, b.content, b.note, b.kind,
            EXISTS(SELECT 1 FROM placements c WHERE c.parent_id = b.id) AS has_children
       FROM blocks b
      WHERE b.id = ? AND b.id NOT IN (SELECT block_id FROM trash)
        AND NOT ${hasRowSql('b.id')} AND ${inFieldSql('b.id')}`,
  ).get(id) as DocumentRow | undefined
}

/** A field value's text, by its holder and its field. */
interface ValueRow {
  block_id: string
  key: string
  value: string
  ref_content: string | null
}

const VALUES = `
  SELECT bp.block_id, bp.key, v.value, r.content AS ref_content
    FROM block_properties bp
    JOIN block_property_values v ON v.property_id = bp.id
    LEFT JOIN blocks r ON r.id = v.ref_block_id`

/**
 * Each holder's values by field, in the order read; a value with no text is left out. Two rows of a node can share a
 * name, a field in the Trash beside a live one (backlog #1374): the reads order them by row, so each read lists them alike.
 */
function fieldsBy(values: readonly ValueRow[]): Map<string, Map<string, string[]>> {
  const fields = new Map<string, Map<string, string[]>>()
  for (const v of values) {
    const text = flattenOrgLabel(v.ref_content ?? v.value).trim()
    if (text === '') continue
    let keys = fields.get(v.block_id)
    if (keys === undefined) fields.set(v.block_id, (keys = new Map<string, string[]>()))
    const list = keys.get(v.key)
    if (list === undefined) keys.set(v.key, [text])
    else list.push(text)
  }
  return fields
}

/** Each block's tags, in the order read. */
function tagsBy(rows: ReadonlyArray<{ block_id: string; tag: string }>): Map<string, string[]> {
  const tags = new Map<string, string[]>()
  for (const t of rows) {
    const list = tags.get(t.block_id)
    if (list === undefined) tags.set(t.block_id, [t.tag])
    else list.push(t.tag)
  }
  return tags
}

/** Calendar blocks sit one (year), two (month) or three (day) below Calendar. */
const calendarDepth = (chain: readonly string[]): number => chain.indexOf(DAYS_BLOCK_ID) + 1

/** The chain above a block by canonical parents, nearest first, to the root. */
function chainOf(id: string, parentOf: (id: string) => string | null): string[] {
  const out: string[] = []
  const seen = new Set([id])
  for (let p = parentOf(id); p !== null && !seen.has(p); p = parentOf(p)) {
    out.push(p)
    seen.add(p)
  }
  return out
}

/**
 * How a block reads in the path of the rows under it, from its chain and its
 * row: none for an anchor, a year or a month, or a block written in no
 * document; a day by its name.
 */
function pathLabel(id: string, chain: readonly string[], row: DocumentRow | undefined): string | null {
  if (ANCHOR_BLOCK_IDS.has(id) || row === undefined) return null
  const depth = calendarDepth(chain)
  if (depth === 1 || depth === 2) return null
  if (depth === 3) return calendarLabel('day', row.content, 'never') ?? row.content
  return blockLabel(row.content, row.kind).trim() || null
}

/** A block's document, from its chain and what the reads gathered. */
function documentOf(
  row: DocumentRow,
  chain: readonly string[],
  label: (id: string) => string | null,
  gathered: { tags: readonly string[] | undefined; fields: ReadonlyMap<string, string[]> | undefined; rows: string[] },
): SemanticDocument {
  const { tags, fields, rows } = gathered
  const heading = textOf(row).trim()
  const note = row.note.trim()
  const excludedBy: ExclusionRule[] = []
  if (ANCHOR_BLOCK_IDS.has(row.id)) excludedBy.push('anchor')
  const depth = calendarDepth(chain)
  if (depth >= 1 && depth <= 3) excludedBy.push('calendar')
  if (row.kind !== null && STRUCTURE_KINDS.has(row.kind)) excludedBy.push('container')
  if (chain.includes(TAGS_BLOCK_ID) || chain.includes(PROPERTIES_BLOCK_ID)) excludedBy.push('schema')
  if (!LETTER.test(heading + note)) excludedBy.push('no-letters')
  const bare = note === '' && row.has_children === 1 && tags === undefined && fields === undefined
  if (bare && heading.split(/\s+/).filter(Boolean).length <= 2) {
    excludedBy.push('bare-container')
  }
  return {
    blockId: row.id,
    heading,
    note,
    path: chain.slice(0, 2).map(label).filter((l): l is string => l !== null),
    tags: tags === undefined ? [] : [...tags],
    fields: [...(fields ?? new Map<string, string[]>())].map(([key, values]) => ({ key, values })),
    rows,
    excludedBy,
  }
}

/**
 * Every block written in full: live, with a place in the outline. `rows`
 * collects each block's subtree, which only the `subtree` variant reads:
 * the Library's is the whole workspace. S1's evaluation reads it; the
 * index reads `semanticDocuments`, by id.
 */
export function listSemanticDocuments(ctx: Ctx, options: { rows?: boolean } = {}): SemanticDocument[] {
  const live = liveBlocks(ctx.db)
  const rows = (ctx.db.prepare(DOCUMENT_ROWS).all() as DocumentRow[]).filter((r) => live.has(r.id))
  const byId = new Map(rows.map((r) => [r.id, r]))

  const parent = canonicalParents(ctx)
  // A node with no row of its own has its first live holder for a parent.
  const heldBy = new Map<string, string | null>()
  const parentOf = (id: string): string | null => {
    if (parent.has(id)) return parent.get(id) ?? null
    if (!heldBy.has(id)) heldBy.set(id, firstLiveFieldHolder(ctx.db, id))
    return heldBy.get(id) ?? null
  }
  const valueRows = new Map<string, DocumentRow | undefined>()
  const rowOf = (id: string): DocumentRow | undefined => {
    const row = byId.get(id)
    if (row !== undefined) return row
    if (!valueRows.has(id)) valueRows.set(id, valueNodeRow(ctx.db, id))
    return valueRows.get(id)
  }

  const childrenOf = new Map<string, string[]>()
  if (options.rows === true) {
    for (const p of statement(ctx.db, 'SELECT block_id, parent_id FROM placements WHERE parent_id IS NOT NULL ORDER BY parent_id, position, rowid')
      .all() as Array<{ block_id: string; parent_id: string }>) {
      const list = childrenOf.get(p.parent_id)
      if (list === undefined) childrenOf.set(p.parent_id, [p.block_id])
      else list.push(p.block_id)
    }
  }
  /** Every row under a block, depth first; a row reached twice is read once. */
  const rowsUnder = (id: string): string[] => {
    const out: string[] = []
    const seen = new Set([id])
    const walk = (at: string) => {
      for (const child of childrenOf.get(at) ?? []) {
        if (seen.has(child)) continue
        seen.add(child)
        const row = byId.get(child)
        if (row === undefined) continue
        const text = [textOf(row).trim(), row.note.trim()].filter(Boolean).join(' ')
        if (text !== '') out.push(text)
        walk(child)
      }
    }
    walk(id)
    return out
  }

  const tags = tagsBy(ctx.db.prepare('SELECT block_id, tag FROM block_tags WHERE implied = 0 ORDER BY tag').all() as Array<{ block_id: string; tag: string }>)
  const fields = fieldsBy(ctx.db.prepare(`${VALUES} ORDER BY bp.block_id, bp.key, bp.id, v.position`).all() as ValueRow[])
  const label = (id: string) => pathLabel(id, chainOf(id, parentOf), rowOf(id))
  return rows.map((row) =>
    documentOf(row, chainOf(row.id, parentOf), label, { tags: tags.get(row.id), fields: fields.get(row.id), rows: options.rows === true ? rowsUnder(row.id) : [] }),
  )
}

/** Ids bound as one JSON list. */
const IN = 'IN (SELECT value FROM json_each(?))'

/**
 * The documents `listSemanticDocuments` writes for `ids`, each read by key
 * (EA9, docs/plans/ea9-semantic-index-by-change.md): its row, the chain
 * above its home placement, its parent's and grandparent's rows, its tags
 * and values. An id written in no document (gone, in the Trash, unplaced,
 * out of the outline's reach) gives none. The index's pass hands it what a
 * change set reaches; `semantic-documents.test.ts` holds it to the whole read.
 */
export function semanticDocuments(ctx: Ctx, ids: Iterable<string>): SemanticDocument[] {
  const wanted = [...new Set(ids)]
  if (wanted.length === 0) return []
  const db = ctx.db
  // The chains, one level of parents a statement.
  const parent = new Map<string, string | null>()
  for (let level = wanted; level.length > 0; ) {
    const found = pageParentsOf(ctx, level)
    for (const id of level) parent.set(id, found.get(id) ?? null)
    level = [...new Set(found.values())].filter((p): p is string => p !== null && !parent.has(p))
  }
  const parentOf = (id: string): string | null => parent.get(id) ?? null
  const chains = new Map(wanted.map((id) => [id, chainOf(id, parentOf)]))
  // The rows the documents read: their own, and their parents' and grandparents' for their paths.
  const read = [...new Set([...wanted, ...[...chains.values()].flatMap((chain) => chain.slice(0, 2))])]
  const live = liveAmong(db, read)
  const byId = new Map(
    (statement(db, `${DOCUMENT_ROWS} AND b.id ${IN}`).all(JSON.stringify(read)) as DocumentRow[])
      .filter((r) => live.has(r.id))
      .map((r) => [r.id, r]),
  )
  const written = wanted.filter((id) => byId.has(id))
  if (written.length === 0) return []
  const tags = tagsBy(
    statement(db, `SELECT block_id, tag FROM block_tags WHERE block_id ${IN} AND implied = 0 ORDER BY tag`).all(JSON.stringify(written)) as Array<{
      block_id: string
      tag: string
    }>,
  )
  const fields = fieldsBy(
    statement(db, `${VALUES} WHERE bp.block_id ${IN} ORDER BY bp.block_id, bp.key, bp.id, v.position`).all(JSON.stringify(written)) as ValueRow[],
  )
  const valueRows = new Map<string, DocumentRow | undefined>()
  const rowOf = (id: string): DocumentRow | undefined => {
    const row = byId.get(id)
    if (row !== undefined) return row
    if (!valueRows.has(id)) valueRows.set(id, valueNodeRow(db, id))
    return valueRows.get(id)
  }
  const label = (id: string) => pathLabel(id, chainOf(id, parentOf), rowOf(id))
  return written.map((id) => documentOf(present(byId.get(id)), present(chains.get(id)), label, { tags: tags.get(id), fields: fields.get(id), rows: [] }))
}

/** The text a model embeds, or a keyword index holds, for one variant. */
export function documentText(doc: SemanticDocument, variant: DocumentVariant): string {
  const lines: string[] = []
  if ((variant === 'path' || variant === 'full') && doc.path.length > 0) {
    lines.push([...doc.path].reverse().join(' › '))
  }
  lines.push(doc.heading)
  if (doc.note !== '') lines.push(doc.note)
  if (variant === 'fields' || variant === 'full') {
    if (doc.tags.length > 0) lines.push(doc.tags.map((t) => `#${t}`).join(' '))
    for (const f of doc.fields) lines.push(`${f.key}: ${f.values.join(', ')}`)
  }
  if (variant === 'subtree') lines.push(...doc.rows)
  return lines.join('\n')
}

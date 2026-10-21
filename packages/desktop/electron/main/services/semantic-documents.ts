// What semantic search indexes: one document per block written in full,
// under four variants, with the rules that leave blocks out
// (docs/plans/s1-semantic-evaluation.md). S1's evaluation picks a variant
// and a set of rules; S2 indexes with them.

import { flattenOrgLabel } from '@aleph/org'
import {
  ANCHOR_BLOCK_IDS,
  CODE_KIND,
  DAYS_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  calendarLabel,
} from '@aleph/shared'
import type { Ctx } from './context.js'
import { liveBlocks } from './library-filing.js'
import { canonicalParents } from './placements.js'
import { blockLabel } from './code-blocks.js'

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
   * parent and grandparent. Anchors, calendar years and months are left
   * out; a day reads as its name ("Friday, 25 September").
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
export const DOCUMENT_VARIANTS: readonly DocumentVariant[] = ['text', 'path', 'fields', 'full', 'subtree']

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
export type ExclusionRule = 'anchor' | 'calendar' | 'container' | 'schema' | 'no-letters' | 'bare-container'
export const EXCLUSION_RULES: readonly ExclusionRule[] = [
  'anchor', 'calendar', 'container', 'schema', 'no-letters', 'bare-container',
]

const STRUCTURE_KINDS = new Set(['fields', 'template', 'options'])
const LETTER = /\p{L}/u

/**
 * Every block written in full: live, with a place in the outline. `rows`
 * collects each block's subtree, which only the `subtree` variant reads:
 * the Library's is the whole workspace.
 */
export function listSemanticDocuments(ctx: Ctx, options: { rows?: boolean } = {}): SemanticDocument[] {
  // What the outline holds (`liveBlocks`): the rows of a block in the Trash
  // go with it, though the Trash names it alone, so a pass drops their
  // vectors and Restore brings them back.
  const live = liveBlocks(ctx.db)
  const rows = (ctx.db
    .prepare(
      `SELECT b.id, b.content, b.note, b.kind,
              EXISTS(SELECT 1 FROM placements c WHERE c.parent_id = b.id) AS has_children
         FROM blocks b
        WHERE b.id NOT IN (SELECT block_id FROM trash)
          AND EXISTS(SELECT 1 FROM placements p WHERE p.block_id = b.id)`,
    )
    .all() as Array<{ id: string; content: string; note: string; kind: string | null; has_children: number }>)
    .filter((r) => live.has(r.id))
  const byId = new Map(rows.map((r) => [r.id, r]))

  const parent = canonicalParents(ctx)
  const parentOf = (id: string): string | null => parent.get(id) ?? null
  /** The chain above a block, nearest first, to the root. */
  const ancestors = (id: string): string[] => {
    const out: string[] = []
    const seen = new Set([id])
    for (let p = parentOf(id); p !== null && !seen.has(p); p = parentOf(p)) {
      out.push(p)
      seen.add(p)
    }
    return out
  }

  const childrenOf = new Map<string, string[]>()
  if (options.rows === true) {
    for (const p of ctx.db
      .prepare('SELECT block_id, parent_id FROM placements WHERE parent_id IS NOT NULL ORDER BY parent_id, position, rowid')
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

  const tags = new Map<string, string[]>()
  for (const t of ctx.db.prepare('SELECT block_id, tag FROM block_tags ORDER BY tag').all() as Array<{ block_id: string; tag: string }>) {
    tags.set(t.block_id, [...(tags.get(t.block_id) ?? []), t.tag])
  }

  const fields = new Map<string, Map<string, string[]>>()
  const values = ctx.db
    .prepare(
      `SELECT bp.block_id, bp.key, v.value, r.content AS ref_content
         FROM block_properties bp
         JOIN block_property_values v ON v.property_id = bp.id
         LEFT JOIN blocks r ON r.id = v.ref_block_id
        ORDER BY bp.block_id, bp.key, v.position`,
    )
    .all() as Array<{ block_id: string; key: string; value: string; ref_content: string | null }>
  for (const v of values) {
    const text = flattenOrgLabel(v.ref_content ?? v.value).trim()
    if (text === '') continue
    const keys = fields.get(v.block_id) ?? new Map<string, string[]>()
    keys.set(v.key, [...(keys.get(v.key) ?? []), text])
    fields.set(v.block_id, keys)
  }

  /** Calendar blocks sit one (year), two (month) or three (day) below Calendar. */
  const calendarDepth = (chain: string[]): number => chain.indexOf(DAYS_BLOCK_ID) + 1

  const pathLabel = (id: string): string | null => {
    if (ANCHOR_BLOCK_IDS.has(id)) return null
    const chain = ancestors(id)
    const depth = calendarDepth(chain)
    const row = byId.get(id)
    if (row === undefined) return null
    if (depth === 1 || depth === 2) return null
    if (depth === 3) return calendarLabel('day', row.content) ?? row.content
    return blockLabel(row.content, row.kind).trim() || null
  }

  return rows.map((row) => {
    const chain = ancestors(row.id)
    const heading = textOf(row).trim()
    const note = row.note.trim()
    const excludedBy: ExclusionRule[] = []
    if (ANCHOR_BLOCK_IDS.has(row.id)) excludedBy.push('anchor')
    const depth = calendarDepth(chain)
    if (depth >= 1 && depth <= 3) excludedBy.push('calendar')
    if (row.kind !== null && STRUCTURE_KINDS.has(row.kind)) excludedBy.push('container')
    if (chain.includes(TAGS_BLOCK_ID) || chain.includes(PROPERTIES_BLOCK_ID)) excludedBy.push('schema')
    if (!LETTER.test(heading + note)) excludedBy.push('no-letters')
    const bare = note === '' && row.has_children === 1 && !tags.has(row.id) && !fields.has(row.id)
    if (bare && heading.split(/\s+/).filter(Boolean).length <= 2) {
      excludedBy.push('bare-container')
    }
    const path = chain.slice(0, 2).map(pathLabel).filter((l): l is string => l !== null)
    return {
      blockId: row.id,
      heading,
      note,
      path,
      tags: tags.get(row.id) ?? [],
      fields: [...(fields.get(row.id) ?? new Map<string, string[]>())].map(([key, vs]) => ({ key, values: vs })),
      rows: options.rows === true ? rowsUnder(row.id) : [],
      excludedBy,
    }
  })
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

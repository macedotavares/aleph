// A tag's nodes, where a formula takes a list (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.13): `SUM([[#invoice]][Total])`.
//
// A link to a tag block yields its carriers: the live nodes that carry the
// tag or a tag at or below it, each once, in their blocks' rowid order, which
// is stable and costs no sort. The keeper keeps the list as columns by those
// rowids, as it keeps a search node's results (`formula-columns.ts`).
//
// The reads go through SQL alone (the kept `tag_lineage` and `tag_extends`),
// so the search thread runs them too: the lineage graph `tag-lineage.ts`
// caches is the main connection's. How the list follows a change set:
// - while a tag of its lineage is named in `tagNames`, a node named in `tags`
//   or `blocks` (tagged, untagged, trashed or restored) is checked and placed
//   by a binary search on its rowid, in one statement, with no whole read; a
//   change set naming none of its tags reads nothing;
// - a tag block of its lineage, those in the Trash among them, named in
//   `blocks`, `places` or the main process's `formulaTags` (renamed, trashed,
//   restored, moved, or a link of Extends added or taken away) reads the list
//   again whole: on the search thread past 5,000 rows.

import type { Database } from 'better-sqlite3'
import { TAGS_BLOCK_ID } from '@aleph/org'
import { isFormulaSourceKey } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { ColumnsBuilder, rowHash, type KeptList, type ListColumns, type PlacedRow, type RowHash, type TagLineage } from './formula-columns.js'
import { liveCell } from './formula-world.js'

/** What a list's key stands for: a node gone, a search node's results, a tag's carriers, a node's rows, or a list read from the graph (FX6, `formula-graph-lists.ts`). */
export type ListKind = { readonly kind: 'gone' | 'search' | 'rows' | 'graph' } | { readonly kind: 'tag'; readonly carriers: number }

const LIST_KIND =
  `SELECT b.kind, EXISTS (SELECT 1 FROM placements WHERE block_id = b.id AND parent_id = '${TAGS_BLOCK_ID}') AND b.content != '', ` +
  '(SELECT count FROM tag_carriers WHERE tag = b.content) FROM blocks b WHERE b.id = ? AND b.id NOT IN (SELECT block_id FROM trash)'

/** What `id` stands for where a list is taken, in one statement; a tag with its carriers as `tag_carriers` counts them. A graph list's key is known by its shape, with none. */
export function listKindOf(db: Database, id: string): ListKind {
  if (isFormulaSourceKey(id)) return { kind: 'graph' }
  const row = statement(db, LIST_KIND, { raw: true }).get(id) as [string | null, number, number | null] | undefined
  if (row === undefined) return { kind: 'gone' }
  const [kind, tag, carriers] = row
  if (kind === 'search') return { kind: 'search' }
  return tag === 1 ? { kind: 'tag', carriers: carriers ?? 0 } : { kind: 'rows' }
}

/** The names of the live tags at or below the tag block `@tag`, itself first. */
const NAMES =
  `WITH t(name) AS (SELECT b.content FROM blocks b JOIN placements p ON p.block_id = b.id AND p.parent_id = '${TAGS_BLOCK_ID}' ` +
  "WHERE b.id = @tag AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash)) " +
  'SELECT name FROM t UNION SELECT l.tag FROM tag_lineage l JOIN t ON l.ancestor = t.name'

/** The tag blocks at or below `@tag` by the links of Extends, those in the Trash among them. */
const LINEAGE_BLOCKS =
  'WITH RECURSIVE down(id) AS (SELECT @tag UNION SELECT e.tag_id FROM tag_extends e JOIN down ON e.parent_id = down.id) SELECT id FROM down'

const CARRIERS =
  'SELECT b.id, b.rowid, b.content, b.kind FROM blocks b WHERE b.id IN (SELECT block_id FROM block_tags WHERE tag IN (SELECT value FROM json_each(?))) ' +
  'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY b.rowid'

/** A tag's carriers read whole, as columns, with the lineage they were read by; null columns for a tag gone. */
export interface TagRead {
  readonly columns: ListColumns | null
  readonly names: string[]
  readonly blocks: string[]
}

/** A tag block's carriers, in their blocks' order, as columns: here, or on the search thread (hashed by `rowHash` there). */
export function readTagColumns(db: Database, tag: string, mark: '.' | ',', hash: RowHash = rowHash): TagRead {
  const names = statement(db, NAMES, { pluck: true }).all({ tag }) as string[]
  const blocks = statement(db, LINEAGE_BLOCKS, { pluck: true }).all({ tag }) as string[]
  if (names.length === 0) return { columns: null, names, blocks }
  const rows = statement(db, CARRIERS, { raw: true }).all(JSON.stringify(names)) as Array<[string, number, string, string | null]>
  const out = new ColumnsBuilder(hash)
  for (const [id, rowid, content, kind] of rows) out.push(id, rowid, liveCell(db, id, content, kind, mark))
  return { columns: out.done(), names, blocks }
}

/** The lineage a read found, as a kept list holds it. */
export function lineageOf(read: TagRead): TagLineage {
  return { names: new Set(read.names), blocks: new Set(read.blocks) }
}

/** What a change set names that a tag's list hears. */
export interface TagChanges {
  readonly blocks: readonly string[]
  readonly places: readonly string[]
  readonly tags?: readonly string[] | undefined
  readonly tagNames?: readonly string[] | undefined
  readonly formulaTags?: readonly string[] | undefined
}

/** What a change set does to a kept tag's list: nothing, the named nodes placed alone, or a read whole. */
export function tagListChange(list: KeptList, changes: TagChanges): 'none' | 'whole' | readonly string[] {
  const lineage = list.tag
  if (lineage === null) return 'none'
  const tagLevel = [changes.blocks, changes.places, changes.formulaTags ?? []].some((ids) => ids.some((id) => lineage.blocks.has(id)))
  if (tagLevel) return 'whole'
  // A change to who carries a tag of its lineage names that tag: none, and nothing is read.
  if (!(changes.tagNames ?? []).some((name) => lineage.names.has(name))) return 'none'
  // A node tagged or untagged, or a carrier trashed or restored.
  const named = new Set([...(changes.tags ?? []), ...changes.blocks])
  return named.size === 0 ? 'none' : [...named]
}

const CHECK =
  'SELECT b.id, b.rowid, b.content, b.kind, b.id NOT IN (SELECT block_id FROM trash) AND EXISTS (SELECT 1 FROM block_tags ' +
  'WHERE block_id = b.id AND tag IN (SELECT value FROM json_each(@names))) FROM blocks b WHERE b.id IN (SELECT value FROM json_each(@ids))'

/** The first index among `rowids` (ascending) whose rowid is not below `rowid`. */
export function lowerBound(rowids: ArrayLike<number>, rowid: number): number {
  let lo = 0
  let hi = rowids.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((rowids[mid] ?? 0) < rowid) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * The named nodes checked in one statement and placed alone: a carrier not
 * held put in at its rowid, a row held that carries the tag no more taken
 * out, by a binary search on the rowids, with no whole read.
 */
export function placeTagged(db: Database, list: KeptList, ids: readonly string[], mark: '.' | ',', hash: RowHash): void {
  const lineage = list.tag
  if (lineage === null) return
  const rows = statement(db, CHECK, { raw: true }).all({ names: JSON.stringify([...lineage.names]), ids: JSON.stringify(ids) }) as Array<
    [string, number, string, string | null, number]
  >
  const gone = new Set<number>()
  const joined = new ColumnsBuilder(hash)
  const at: number[] = []
  // In rowid order, so the rows put in at one place go in theirs.
  rows.sort((a, b) => a[1] - b[1])
  for (const [id, rowid, content, kind, carrier] of rows) {
    const i = lowerBound(list.rowids, rowid)
    const held = list.rowids[i] === rowid
    if (held && carrier === 0) gone.add(i)
    else if (!held && carrier === 1) {
      joined.push(id, rowid, liveCell(db, id, content, kind, mark))
      // Among the rows kept: the rows before it, less those taken out.
      at.push(i)
    }
  }
  if (gone.size === 0 && at.length === 0) return
  const from = joined.done()
  const placed: PlacedRow[] = at.map((i, j) => ({ at: i - [...gone].filter((g) => g < i).length, from, j }))
  list.splice(gone, placed)
}

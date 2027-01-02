// The rows Aleph takes away for good, and the store of those a delete took
// (`take-away.ts`, docs/plans/empty-rows-skip-the-trash.md): what a row
// owns in each table (`OWNED`), read before it goes and inserted again as
// it was, every column. Two deletes keep theirs here for the session: an
// empty row's (`takeAwayEmpty`), and a row of one link swapped for its node
// (`convertToClone`, backlog #156: its undo receipt carried 5 of its 24
// columns). Its own module, so `clones.ts` and `take-away.ts` both read
// it with no cycle between them. A swapped row is no deleted one: only its
// swap's undo brings it back, and the trash and the paste's guards read it
// as gone, as they did before the store held it.
//
// An entry whose row is in the index again is stale: the write that took it
// was rolled back (a preview always is, an edit refused at a later op is),
// or the row came back another way. It reads as no entry, and goes (backlog
// #157: the paste's guards read such a row, still there, as gone).

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { dropSharedBlocks, settleSharedAt } from '../org-sync/shared-blocks.js'

/**
 * What the store writes with: the part of a `Ctx` (`context.ts`) it needs,
 * named apart, as importing that module closes cycles the dependency gate
 * refuses.
 */
interface Writes {
  db: Database
  requestOrgSync: () => void
}

type Value = string | number | bigint | null | Buffer
export type Row = Record<string, Value>

/** What an undo or a delete took away for good: each table's rows, in the order they go back. */
export interface TakenRows {
  root: string
  tables: Array<[table: string, rows: Row[]]>
}

/**
 * The tables a block's own rows live in, in the order they go back, and how
 * a subtree's rows are found in each (`@ids`: its blocks). Every table of
 * the index is here, in `KEPT_FROM`, or in `ELSEWHERE`
 * (`take-away.test.ts`), so a new one can't be left out unseen.
 */
const IN_IDS = 'IN (SELECT value FROM json_each(@ids))'
const BY_BLOCK = `block_id ${IN_IDS}`
export const OWNED: ReadonlyArray<readonly [table: string, where: string]> = [
  ['blocks', `id ${IN_IDS}`],
  ['placements', BY_BLOCK],
  ['block_tags', BY_BLOCK],
  ['block_properties', BY_BLOCK],
  ['block_property_values', `property_id IN (SELECT id FROM block_properties WHERE ${BY_BLOCK})`],
  ['block_hidden_fields', BY_BLOCK],
  ['block_template_declines', `${BY_BLOCK} OR source_id ${IN_IDS}`],
  ['block_views', BY_BLOCK],
  ['block_search_queries', BY_BLOCK],
  ['block_trails', BY_BLOCK],
  ['built_rows', BY_BLOCK],
  ['asset_widths', BY_BLOCK],
  ['cover_positions', BY_BLOCK],
  ['graph_node_positions', `node_id ${IN_IDS}`],
]

/** A table's or a column's name, from the code or the schema, checked as a plain SQL name and quoted. */
function sqlName(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`Not a plain SQL name: ${name}`)
  return `"${name}"`
}

/** Each owned table's read and delete, made once from the names above. */
const OWNED_SQL = OWNED.map(([table, where]) => ({
  table,
  read: `SELECT * FROM ${sqlName(table)} WHERE ${where} ORDER BY rowid`,
  remove: `DELETE FROM ${sqlName(table)} WHERE ${where}`,
}))

/** The statement that puts a row of `table` back, its `columns` bound by name. */
function insertSql(table: string, columns: readonly string[]): string {
  return `INSERT INTO ${sqlName(table)} (${columns.map(sqlName).join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`
}

/** Tables their triggers or a settle keep from the owned ones: they follow the deletes and the inserts. */
export const KEPT_FROM = new Set([
  'block_links',
  'block_places',
  'builds_owed',
  'count_changes',
  'tag_carriers',
  'tag_lineage',
  'day_rows',
  'day_rows_pending',
  'effective_tag_properties',
  'fields_owed',
  'file_nodes',
  'graph_chunks',
  'graph_dates',
  'graph_days',
  'graph_edges',
  'graph_folded',
  'graph_free',
  'graph_layout',
  'graph_nodes',
  'graph_pending',
  'graph_tags',
  'graph_unplaced',
  'search_words',
  'search_dictionary',
  'notes_fts',
  'labels_behind',
  'labels_waiting',
  'labels_behind_names',
  'list_rows',
  'org_unwritten',
  'place_notes',
  'place_pins',
  'pin_changes',
  'value_fields',
])

/** Tables no made row owns a row of: a tag's or a field's own (refused), the trash (refused), a shared node's (refused, `./shared-guard.ts`), the workspace's. */
export const ELSEWHERE = new Set([
  'property_definitions',
  'tag_children',
  'tag_clippings',
  'tag_colors',
  'tag_extends',
  'tag_field_settings',
  'tag_properties',
  'tag_tasks',
  'tag_text_formulas',
  'trash',
  'aleph_file_state',
  'index_zone',
  'org_file_state',
  'org_files',
  'org_files_ahead',
  'org_files_outside',
  'org_preamble',
  'private_places',
  'search_fts_paused',
  'shared_blocks',
  'shared_nodes',
  'shared_rooms',
  'shared_stays',
  'shared_stays_ended',
  'shared_taken_out',
  'shared_trash_waiting',
  'workspace_settings',
])

/**
 * The subtree's own rows, read in the order they were made (by rowid), the
 * order a redo inserts them in again. Unordered, a lookup by `@ids` reads
 * them in id order, which holds random bits: the redo then made a row after
 * its own child, and the same steps built another index at every run.
 */
export function readTaken(db: Database, root: string, ids: readonly string[]): TakenRows {
  const json = JSON.stringify(ids)
  return {
    root,
    tables: OWNED_SQL.map(({ table, read }) => [table, statement(db, read).all({ ids: json }) as Row[]]),
  }
}

/** Each table's rows inserted again, in the order they were read. */
export function insertTaken(db: Database, taken: TakenRows): void {
  db.transaction(() => {
    for (const [table, rows] of taken.tables) {
      for (const row of rows) statement(db, insertSql(table, Object.keys(row))).run(row)
    }
    // Made again under a shared row, they are that node's rows again (../org-sync/shared-blocks.ts).
    settleSharedAt(db, taken.root)
  })()
}

/** How a row went: deleted, as an empty row is, or swapped for its node. */
export type TakenHow = 'deleted' | 'swapped'

/** A row a delete or a swap took away for good, and the trashed rows it moved out from under it. */
export interface EmptiedRow {
  taken: TakenRows
  held: Array<{ placementId: string; position: string }>
  how: TakenHow
}

/** By block id, for the session: no cap (one row each), each let go when it comes back. */
const emptied = new WeakMap<Database, Map<string, EmptiedRow>>()

function emptiedOf(db: Database): Map<string, EmptiedRow> {
  let map = emptied.get(db)
  if (map === undefined) emptied.set(db, (map = new Map<string, EmptiedRow>()))
  return map
}

/** Whether the index holds `blockId`: an entry for a row it holds is stale. */
export function inIndex(db: Database, blockId: string): boolean {
  return statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(blockId) !== undefined
}

/** The entry for `blockId` if it went `how`, a stale one let go first. */
function entryOf(db: Database, blockId: string, how: TakenHow): EmptiedRow | undefined {
  const map = emptied.get(db)
  const row = map?.get(blockId)
  if (row === undefined) return undefined
  if (!inIndex(db, blockId)) return row.how === how ? row : undefined
  map?.delete(blockId)
  return undefined
}

/** Whether the session holds a row a delete took away for good. */
export function isEmptied(db: Database, blockId: string): boolean {
  return entryOf(db, blockId, 'deleted') !== undefined
}

/** The store as it stands, for a large write to put back if it is refused (`markTaking`). */
export function emptiedAsTheyStand(db: Database): Map<string, EmptiedRow> {
  return new Map(emptiedOf(db))
}

/** The store as `emptiedAsTheyStand` found it (`refusedTaking`). */
export function putEmptiedBack(db: Database, rows: Map<string, EmptiedRow>): void {
  emptied.set(db, rows)
}

/** Every row of `ids` in the tables it owns, deleted, the rows under first. */
export function deleteTaken(db: Database, ids: readonly string[]): void {
  const json = JSON.stringify(ids)
  for (const { remove } of [...OWNED_SQL].reverse()) statement(db, remove).run({ ids: json })
  dropSharedBlocks(db, ids)
}

/**
 * A row gone for good, held for its undo: every row it owns read, then
 * deleted, with the trashed rows it moved out from under it (`held`).
 */
export function takeAwayForGood(ctx: Writes, blockId: string, held: EmptiedRow['held'], how: TakenHow): void {
  const taken = readTaken(ctx.db, blockId, [blockId])
  deleteTaken(ctx.db, [blockId])
  emptiedOf(ctx.db).set(blockId, { taken, held, how })
  ctx.requestOrgSync()
}

/** A row that went `how`, made again with its id, place, times and every column; false when none is held. */
export function bringBackEmptied(ctx: Writes, blockId: string, how: TakenHow): boolean {
  const row = entryOf(ctx.db, blockId, how)
  if (row === undefined) return false
  emptied.get(ctx.db)?.delete(blockId)
  insertTaken(ctx.db, row.taken)
  const move = statement(ctx.db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  for (const h of row.held) move.run(blockId, h.position, h.placementId)
  ctx.requestOrgSync()
  return true
}

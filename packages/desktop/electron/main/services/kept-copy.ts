// The copy a member keeps of a node someone else shared, once it ends for them (docs/plans/kept-copy.md, step 2):
// the node's rows made again in the index under ids of their own, an ordinary node of the person's, and what the
// person's own notes said of the node pointed at the copy. The shared node itself leaves the index whole.
//
// One write does it all, so a copy is made whole or not at all: the caller holds the transaction, in one turn below
// 500 rows and as a long write in slices from there (`keepCopySteps` yields every 500 rows). The ids come from the
// caller (`copyIdOf` in `../sharing/kept-copy-id.ts`), so every computer of the person makes the same copy. The
// workspace's document holds no record of a shared block (`../document/adopt-shared.ts`): the copy's rows reach it
// as new records through the index's triggers, and deleting the shared rows writes nothing to it.
//
// What the person's notes say of a row of the node, and where each place is found: a link in a row's text or in a
// built row's typed text, in a field's value, or in a search's query (`block_links`); a field holding the row
// (`ref_block_id`); a row made at it (`made_at`); a place or a pin of it, and a row of theirs placed under it (rows
// they sent to the Trash, clones of their own nodes). A trail's two ends are not followed (the plan's section 8).

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { quoteIdent } from '../db/sql.js'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { fileIfOrphaned, fileUnplacedRows, liveAmong, reconcileLibraryFiling } from './library-filing.js'
import { fieldRowId } from './tag-fields.js'
import { deleteTaken, insertTaken, readTaken, type Row, type TakenRows } from './taken-rows.js'

/** The rows a slice of the write takes before it may pause. */
const EVERY = 500

/** `IN` the ids bound as JSON at `?`. */
const IN = 'IN (SELECT value FROM json_each(?))'

/** The blocks of the shared node `node`: its own block and every row its file writes. */
function blocksOf(db: Database, node: string): string[] {
  return statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id = ?', { pluck: true }).all(node) as string[]
}

/** Placements of the person's own around the node, read before its rows go, and the Trash's rows among its blocks. */
interface Around {
  /** A row outside the node under one of its rows: one they sent to the Trash, a clone of a node of theirs. */
  below: Row[]
  /** A place of one of its rows under a row outside it: their places, their pins. */
  above: Row[]
  trash: Row[]
}

/**
 * Whether the person's index holds anything of theirs that needs the node: the outline holds it, a pin of one of
 * its rows, or a link, a search or a field of theirs that names one of its rows. A node they only opened needs
 * none of it, and leaves with nothing kept.
 */
export function keptByIndex(db: Database, node: string): boolean {
  const blocks = blocksOf(db, node)
  if (blocks.length === 0) return false
  if (liveAmong(db, [node]).has(node)) return true
  const ids = JSON.stringify(blocks)
  const named = statement(
    db,
    `SELECT EXISTS (SELECT 1 FROM placements WHERE parent_id = ? AND block_id ${IN})
         OR EXISTS (SELECT 1 FROM block_links l WHERE l.target ${IN} AND ${FROM_OUTSIDE})
         OR EXISTS (SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
                     WHERE v.ref_block_id ${IN} AND bp.block_id NOT ${IN})`,
    { pluck: true },
  ).get(FAVORITES_BLOCK_ID, ids, ids, ids, ids, ids, ids)
  return named === 1
}

/** A link's source outside the node, with the node's blocks bound twice after: a row's text or query, or a value of a row's field. */
const FROM_OUTSIDE = `CASE l.source_kind WHEN 'value' THEN EXISTS (
    SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = l.source_id AND bp.block_id NOT ${IN})
  ELSE l.source_id NOT ${IN} END`

/**
 * The copy made as a large write's steps (`write-line.ts`): the shared node's rows read, the person's notes pointed
 * at the copy's ids (`idOf`), the node's rows and its room taken out of the index, the copy's rows made from what
 * was read with every id rewritten, then the places and Trash rows around it, and the copy filed in the Library
 * when it has no place (`fileCopy`). `rows` false is for a computer whose copy's rows arrived already from another
 * computer of the person's (the plan's decision 11): it makes no row, and points what it alone still holds at the
 * copy.
 *
 * Yields how many of the node's rows are done after every 500 (a row is half done once its old row went and done
 * once its copy is made). Throws, so the caller's write rolls back whole, when a row of the index still names an
 * old id after it, or when the copy holds fewer rows than the node did.
 */
export function* keepCopySteps(ctx: Ctx, node: string, idOf: (id: string) => string, rows: boolean): Generator<number, void, void> {
  const { db } = ctx
  const blocks = blocksOf(db, node)
  const map = new Map(blocks.map((id) => [id, idOf(id)]))
  const rewrite = rewriterOf(map)
  const ids = JSON.stringify(blocks)
  const taken = rows ? readTaken(db, node, blocks) : null
  const around = readAround(db, ids)
  const fields = pointNotes(db, ids, rewrite)
  const progress = { done: 0, step: rows ? 0.5 : 1 }
  yield* dropSteps(db, node, blocks, progress)
  if (taken !== null) yield* insertSteps(db, taken, map, progress)
  placeAround(db, around, rewrite)
  // A field's node is pointed at the copy once the copy's row is there to hold it: the delete set it null.
  const holds = statement(db, 'UPDATE block_property_values SET ref_block_id = ? WHERE id = ?')
  for (const [value, ref] of fields) holds.run(map.get(ref) ?? ref, value)
  fileCopy(ctx, map.get(node) ?? node)
  ctx.requestOrgSync()
  checkCopy(db, ids, rows ? [...map.values()] : null)
}

/**
 * The copy's root filed by the Library's rule, then filed in the Library where it has no place of its own left: a
 * copy only pinned (a pin is no home), and one nothing places or holds, kept because the person wrote in it. A
 * copy a field holds lives in that field, as any node a field holds does (`fileUnplacedRows`).
 */
function fileCopy(ctx: Ctx, root: string): void {
  reconcileLibraryFiling(ctx, root)
  fileIfOrphaned(ctx.db, root)
  fileUnplacedRows(ctx.db, [root])
}

/**
 * The shared node `node` taken out of the index whole, with nothing kept: its rows and what they own, its Trash
 * rows, and its room. The caller holds the transaction and has lifted the guard.
 */
export function dropSharedNode(ctx: Ctx, node: string): void {
  const blocks = blocksOf(ctx.db, node)
  for (const _ of dropSteps(ctx.db, node, blocks, { done: 0, step: 1 }));
  ctx.requestOrgSync()
}

/** How many of the node's rows a write has done, and what one row's step adds. */
interface Progress {
  done: number
  step: number
}

/** The node's rows deleted 500 at a time with what they own, then its Trash rows and its room. */
function* dropSteps(db: Database, node: string, blocks: readonly string[], progress: Progress): Generator<number, void, void> {
  for (let from = 0; from < blocks.length; from += EVERY) {
    const slice = blocks.slice(from, from + EVERY)
    deleteTaken(db, slice)
    progress.done += slice.length * progress.step
    yield Math.floor(progress.done)
  }
  statement(db, `DELETE FROM trash WHERE block_id ${IN}`).run(JSON.stringify(blocks))
  statement(db, 'DELETE FROM shared_nodes WHERE node_id = ?').run(node)
  statement(db, 'DELETE FROM shared_rooms WHERE node_id = ?').run(node)
}

/**
 * The rows read, each table's in its order, rewritten and inserted 500 at a time; the node's home under the Shared
 * node left out. A defined field's row takes the id its row's copy reads it under (`fieldRowId`), as a load and the
 * workspace's document give it, so the copy reads alike on every computer and after a rebuild.
 */
function* insertSteps(db: Database, taken: TakenRows, map: ReadonlyMap<string, string>, progress: Progress): Generator<number, void, void> {
  const fieldRows = (taken.tables.find(([table]) => table === 'block_properties')?.[1] ?? []).flatMap((row) => {
    const [id, block, property] = [row['id'], row['block_id'], row['property_id']]
    return typeof id === 'string' && typeof block === 'string' && typeof property === 'string'
      ? [[id, fieldRowId(map.get(block) ?? block, property)] as const]
      : []
  })
  const rewrite = rewriterOf(new Map([...map, ...fieldRows]))
  const root = rewrite.id(taken.root)
  let since = 0
  for (const [table, rows] of taken.tables) {
    const kept = table === 'placements' ? rows.filter((row) => row['parent_id'] !== SHARED_BLOCK_ID) : rows
    for (let from = 0; from < kept.length; from += EVERY) {
      const slice = kept.slice(from, from + EVERY).map(rewrite.row)
      insertTaken(db, { root, tables: [[table, slice]] })
      if (table === 'blocks') progress.done += slice.length * progress.step
      since += slice.length
      if (since < EVERY) continue
      since = 0
      yield Math.floor(progress.done)
    }
  }
}

/** What `keepCopySteps` reads around the node before its rows go. */
function readAround(db: Database, ids: string): Around {
  return {
    below: statement(db, `SELECT * FROM placements WHERE parent_id ${IN} AND block_id NOT ${IN} ORDER BY rowid`).all(ids, ids) as Row[],
    above: statement(db, `SELECT * FROM placements WHERE block_id ${IN} AND parent_id NOT ${IN} AND parent_id != ? ORDER BY rowid`).all(
      ids,
      ids,
      SHARED_BLOCK_ID,
    ) as Row[],
    trash: statement(db, `SELECT * FROM trash WHERE block_id ${IN} ORDER BY rowid`).all(ids) as Row[],
  }
}

/**
 * The person's own notes pointed at the copy's ids, each by a plain `UPDATE`, so the links, the labels, the
 * searches and the workspace's document follow by their triggers: the texts, typed texts, values and queries that
 * link to a row of the node, and the rows made at one. The fields that hold a row of the node as their node, by
 * value id, with the row each holds: the caller points them once the copy's rows are there.
 */
function pointNotes(db: Database, ids: string, rewrite: Rewrite): Map<string, string> {
  const linking = statement(db, `SELECT DISTINCT source_id FROM block_links WHERE target ${IN} AND source_kind = ? AND source_id NOT ${IN}`, { pluck: true })
  const texts = linking.all(ids, 'block', ids) as string[]
  rewriteColumn(db, { table: 'blocks', column: 'content', key: 'id' }, texts, rewrite)
  rewriteColumn(db, { table: 'built_rows', column: 'typed', key: 'block_id' }, texts, rewrite)
  const queries = linking.all(ids, 'query', ids) as string[]
  rewriteColumn(db, { table: 'block_search_queries', column: 'query_json', key: 'block_id' }, queries, rewrite)
  const outsideValue = `JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id NOT ${IN}`
  const values = statement(
    db,
    `SELECT DISTINCT v.id FROM block_links l JOIN block_property_values v ON v.id = l.source_id ${outsideValue} AND l.target ${IN} AND l.source_kind = 'value'`,
    { pluck: true },
  ).all(ids, ids) as string[]
  rewriteColumn(db, { table: 'block_property_values', column: 'value', key: 'id' }, values, rewrite)
  const made = statement(db, 'UPDATE blocks SET made_at = ? WHERE id = ?')
  const madeAt = statement(db, `SELECT id, made_at FROM blocks WHERE made_at ${IN} AND id NOT ${IN}`).raw().all(ids, ids) as Array<[string, string]>
  for (const [id, at] of madeAt) made.run(rewrite.id(at), id)
  const fields = statement(db, `SELECT v.id, v.ref_block_id FROM block_property_values v ${outsideValue} AND v.ref_block_id ${IN}`)
    .raw()
    .all(ids, ids) as Array<[string, string]>
  return new Map(fields)
}

/** A text column of a table that may name a row of the node, and the column that names its rows. */
interface TextColumn {
  table: 'blocks' | 'built_rows' | 'block_search_queries' | 'block_property_values'
  column: 'content' | 'typed' | 'query_json' | 'value'
  key: 'id' | 'block_id'
}

/** `at.column` rewritten on the rows `keys` name, written only where it changes. */
function rewriteColumn(db: Database, at: TextColumn, keys: readonly string[], rewrite: Rewrite): void {
  if (keys.length === 0) return
  const read = statement(db, `SELECT ${at.key}, ${at.column} FROM ${at.table} WHERE ${at.key} ${IN}`)
  const write = statement(db, `UPDATE ${at.table} SET ${at.column} = ? WHERE ${at.key} = ?`)
  for (const [row, text] of read.raw().all(JSON.stringify(keys)) as Array<[string, string]>) {
    const next = rewrite.text(text)
    if (next !== text) write.run(next, row)
  }
}

/** The places around the node made again with its ids rewritten, each where its child has no place under that parent yet, and its Trash rows. */
function placeAround(db: Database, around: Around, rewrite: Rewrite): void {
  for (const row of [...around.above, ...around.below].map(rewrite.row)) {
    statement(
      db,
      `INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at, is_reference)
       SELECT @id, @block_id, @parent_id, @position, @created_at, @is_reference
        WHERE NOT EXISTS (SELECT 1 FROM placements WHERE block_id = @block_id AND parent_id IS @parent_id)`,
    ).run(row)
  }
  for (const row of around.trash.map(rewrite.row)) {
    const columns = Object.keys(row)
    statement(db, `INSERT OR IGNORE INTO trash (${columns.map((c) => quoteIdent(c)).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(
      ...Object.values(row),
    )
  }
}

/** Throws when a row of the index still names a block of the node, or when the copy's rows `made` are not all in the index. */
function checkCopy(db: Database, ids: string, made: readonly string[] | null): void {
  const left = statement(
    db,
    `SELECT EXISTS (SELECT 1 FROM blocks WHERE id ${IN}) OR EXISTS (SELECT 1 FROM placements WHERE block_id ${IN})
         OR EXISTS (SELECT 1 FROM placements WHERE parent_id ${IN}) OR EXISTS (SELECT 1 FROM block_links WHERE target ${IN})`,
    { pluck: true },
  ).get(ids, ids, ids, ids)
  if (left === 1) throw new Error('The kept copy left a row naming the shared node.')
  if (made === null) return
  const count = statement(db, `SELECT COUNT(*) FROM blocks WHERE id ${IN}`, { pluck: true }).get(JSON.stringify(made)) as number
  if (count !== made.length) throw new Error('The kept copy holds fewer rows than the shared node.')
}

/** How the ids of the node's blocks are rewritten: a whole id, a text that holds ids, and a row read from the index. */
interface Rewrite {
  id: (id: string) => string
  text: (text: string) => string
  row: (row: Row) => Row
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu
const WHOLE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

/** The columns of a row read from the index whose value is a block's id, whole. */
const ID_COLUMNS = new Set([
  'id',
  'block_id',
  'parent_id',
  'property_id',
  'ref_block_id',
  'node_id',
  'source_id',
  'root_id',
  'made_at',
  'template_source_id',
  'from_id',
  'to_id',
])

/**
 * The rewrite through `map`: each UUID in a text found by its shape and swapped when the map holds it. An id of
 * the node that isn't UUID-shaped is swapped where a text holds it exactly as a link's target or a JSON string, and
 * where a column holding an id holds it whole, so a word of the same letters in a row's text stays as it is.
 */
function rewriterOf(map: ReadonlyMap<string, string>): Rewrite {
  const others = [...map.keys()].filter((id) => !WHOLE_UUID.test(id))
  const escaped = others.map((id) => id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|')
  const exact = others.length === 0 ? null : new RegExp(`(?<=\\[\\[(?:id|ref):|")(?:${escaped})(?=\\]|")`, 'gu')
  const id = (value: string): string => map.get(value) ?? value
  const text = (value: string): string => {
    const swapped = value.replace(UUID, id)
    return exact === null ? swapped : swapped.replace(exact, id)
  }
  const row = (from: Row): Row => {
    const out: Row = {}
    for (const [column, value] of Object.entries(from)) {
      out[column] = typeof value !== 'string' ? value : ID_COLUMNS.has(column) ? text(id(value)) : text(value)
    }
    return out
  }
  return { id, text, row }
}

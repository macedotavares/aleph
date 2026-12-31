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
// (`ref_block_id`); a row made at it (`made_at`); a trail's two ends; what a Trash entry of theirs keeps of what its
// going changed; a place or a pin of it, and a row of theirs placed under it (rows they sent to the Trash, clones of
// their own nodes). Every id the copy's rows take is derived from the old one, a place's and a value's too.
//
// A row of another shared node is no note of the person's: what it says reaches everyone in that node, whoever wrote
// it. So an ending leaves its list, text, fields and trails as they are, naming the node that ended (backlog #2397).

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, newBlockId } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { quoteIdent } from '../db/sql.js'
import { statement } from '../db/statements.js'
import { settleSharedAt } from '../org-sync/shared-blocks.js'
import type { Ctx } from './context.js'
import { fileIfOrphaned, fileUnplacedRows, liveAmong, reconcileLibraryFiling } from './library-filing.js'
import { fieldRowId } from './tag-fields.js'
import { stripOrgLinks } from './org-links.js'
import { settleTrashHeld } from './trash-held.js'
import { deleteTaken, insertTaken, readTaken, type Row, type TakenRows } from './taken-rows.js'

/** The rows a slice of the write takes before it may pause. */
const EVERY = 500

/** `IN` the ids bound as JSON at `?`. */
const IN = 'IN (SELECT value FROM json_each(?))'

/** The blocks of the shared node `node`: its own block and every row its file writes. */
function blocksOf(db: Database, node: string): string[] {
  return statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id = ?', { pluck: true }).all(node) as string[]
}

/**
 * The rows of every other shared node than `node`, which an ending leaves as they are: the rows its file writes, and
 * those sent to the Trash from a place in it, with what hangs under them, which a restore puts back there. A row filed
 * in the Library is its person's own wherever it stands (docs/plans/network.md, rule 9).
 */
function rowsOfOthers(db: Database, node: string): string[] {
  return statement(
    db,
    `WITH RECURSIVE theirs(id) AS (
       SELECT block_id FROM shared_blocks WHERE node_id != @node
       UNION SELECT p.block_id FROM theirs JOIN placements p ON p.parent_id = theirs.id JOIN trash t ON t.block_id = p.block_id
        WHERE p.id = (SELECT q.id FROM placements q WHERE q.block_id = p.block_id ORDER BY q.created_at, q.rowid LIMIT 1)
          AND NOT EXISTS (SELECT 1 FROM placements f WHERE f.block_id = p.block_id AND f.parent_id = @library)
       UNION SELECT t.block_id FROM theirs JOIN block_properties bp ON bp.block_id = theirs.id
         JOIN block_property_values v ON v.property_id = bp.id JOIN trash t ON t.block_id = v.ref_block_id AND t.root_id IS NOT NULL)
     SELECT id FROM theirs`,
    { pluck: true },
  ).all({ node, library: LIBRARY_BLOCK_ID }) as string[]
}

/** Placements of the person's own around the node, read before its rows go, and the Trash's rows among its blocks. */
interface Around {
  /** A row outside the node under one of its rows: one they sent to the Trash, a clone of a node of theirs. */
  below: Row[]
  /** A place of one of its rows under a row of their own: their places, their pins. */
  above: Row[]
  trash: Row[]
}

/**
 * Whether the person's index holds anything of theirs that needs the node: the outline holds it, a pin of one of
 * its rows, a link, a search, a field or a trail of theirs that names one of its rows, or a row in the Trash that
 * is one of its rows or was placed under one (a row they sent to the Trash from the node keeps its place there).
 * A node they only opened needs none of it, and leaves with nothing kept.
 */
export function keptByIndex(db: Database, node: string): boolean {
  const blocks = blocksOf(db, node)
  if (blocks.length === 0) return false
  if (liveAmong(db, [node]).has(node)) return true
  const named = statement(
    db,
    `SELECT EXISTS (SELECT 1 FROM placements WHERE parent_id = @pins AND block_id ${IN_R})
         OR EXISTS (SELECT 1 FROM block_links l WHERE l.target ${IN_R} AND ${FROM_OUTSIDE})
         OR EXISTS (SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
                     WHERE v.ref_block_id ${IN_R} AND bp.block_id NOT ${IN_R})
         OR EXISTS (SELECT 1 FROM block_trails WHERE (from_id ${IN_R} OR to_id ${IN_R}) AND block_id NOT ${IN_R})
         OR EXISTS (SELECT 1 FROM trash WHERE block_id ${IN_R})
         OR EXISTS (SELECT 1 FROM placements p JOIN trash t ON t.block_id = p.block_id WHERE p.parent_id ${IN_R})`,
    { pluck: true },
  ).get({ pins: FAVORITES_BLOCK_ID, ids: JSON.stringify(blocks) })
  return named === 1
}

/** `IN` the node's blocks, bound as JSON at `@ids`. */
const IN_R = 'IN (SELECT value FROM json_each(@ids))'

/** A link's source outside the node: a row's text or query, or a value of a row's field. */
const FROM_OUTSIDE = `CASE l.source_kind WHEN 'value' THEN EXISTS (
    SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = l.source_id AND bp.block_id NOT ${IN_R})
  ELSE l.source_id NOT ${IN_R} END`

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
  const ids = JSON.stringify(blocks)
  const taken = rows ? readTaken(db, node, blocks) : null
  const others = rowsOfOthers(db, node)
  const apart = JSON.stringify([...blocks, ...others])
  const around = readAround(db, ids, apart)
  const fields = pointNotes(db, ids, apart, rewriterOf(map))
  // Every row the copy makes takes an id derived from its old one: a block's, a place's, a field's and a value's.
  const rewrite = rewriterOf(new Map([...map, ...ownIdsOf([...(taken?.tables ?? []), ['placements', [...around.above, ...around.below]]], map, idOf)]))
  const progress = { done: 0, step: rows ? 0.5 : 1 }
  yield* dropSteps(db, node, blocks, progress)
  if (taken !== null) yield* insertSteps(db, taken, new Set([SHARED_BLOCK_ID, ...others]), rewrite, progress)
  placeAround(db, around, rewrite)
  // A field's node is pointed at the copy once the copy's row is there to hold it: the delete set it null.
  const holds = statement(db, 'UPDATE block_property_values SET ref_block_id = ? WHERE id = ?')
  for (const [value, ref] of fields) holds.run(map.get(ref) ?? ref, value)
  fileCopy(ctx, map.get(node) ?? node)
  ctx.requestOrgSync()
  checkCopy(db, ids, JSON.stringify(rowsOfOthers(db, node)), rows ? [...map.values()] : null)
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
  keepNamed(db, JSON.stringify(blocks), JSON.stringify(rowsOfOthers(db, node)))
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
 * The fields of another shared node's rows that hold a row of the node as their node, which its delete would empty:
 * each holds the line `[[id:…]]` in a block of its own, as a load reads a value whose node is nowhere
 * (`../org-sync/bare-value-links.ts`). The field still names the node, and reads as any link to one they can't open.
 */
function keepNamed(db: Database, ids: string, others: string): void {
  const held = statement(
    db,
    `SELECT v.id, v.ref_block_id, bp.block_id, b.created_at FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
       JOIN blocks b ON b.id = bp.block_id
      WHERE v.ref_block_id ${IN} AND bp.block_id ${IN}`,
  )
    .raw()
    .all(ids, others) as Array<[string, string, string, number]>
  for (const [value, ref, holder, at] of held) {
    const block = newBlockId(at)
    const line = `[[id:${ref}]]`
    statement(db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(block, line, at, at)
    statement(db, 'UPDATE block_property_values SET value = ?, ref_block_id = ? WHERE id = ?').run(stripOrgLinks(line), block, value)
    settleSharedAt(db, block, [holder])
  }
  // A field of a row in the Trash: its new block is the Trash's with it.
  if (held.length > 0) settleTrashHeld(db)
}

/** The tables whose rows have an id of their own beside their block's. */
const OWN_IDS = new Set(['placements', 'block_properties', 'block_property_values'])

/**
 * The copy's ids for the rows of `tables` that have an id of their own, each derived from its old id (`idOf`), so
 * every computer of the person makes the same copy and a later share of the node meets none of them. A defined
 * field's row takes the id its row's copy reads it under (`fieldRowId`), as a load and the workspace's document
 * give it, so the copy reads alike after a rebuild too.
 */
function ownIdsOf(tables: ReadonlyArray<readonly [string, Row[]]>, map: ReadonlyMap<string, string>, idOf: (id: string) => string): Array<[string, string]> {
  const out: Array<[string, string]> = []
  for (const [table, rows] of tables) {
    if (!OWN_IDS.has(table)) continue
    for (const row of rows) {
      const [id, block, property] = [row['id'], row['block_id'], row['property_id']]
      if (typeof id !== 'string') continue
      const defined = table === 'block_properties' && typeof block === 'string' && typeof property === 'string'
      out.push([id, defined ? fieldRowId(map.get(block) ?? block, property) : idOf(id)])
    }
  }
  return out
}

/** The rows read, each table's in its order, rewritten and inserted 500 at a time; the places under a row of `not` left out: the node's home, and the lists of other shared nodes. */
function* insertSteps(db: Database, taken: TakenRows, not: ReadonlySet<unknown>, rewrite: Rewrite, progress: Progress): Generator<number, void, void> {
  const root = rewrite.id(taken.root)
  let since = 0
  for (const [table, rows] of taken.tables) {
    const kept = table === 'placements' ? rows.filter((row) => !not.has(row['parent_id'])) : rows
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
function readAround(db: Database, ids: string, apart: string): Around {
  return {
    below: statement(db, `SELECT * FROM placements WHERE parent_id ${IN} AND block_id NOT ${IN} ORDER BY rowid`).all(ids, ids) as Row[],
    above: statement(db, `SELECT * FROM placements WHERE block_id ${IN} AND parent_id NOT ${IN} AND parent_id != ? ORDER BY rowid`).all(
      ids,
      apart,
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
function pointNotes(db: Database, ids: string, apart: string, rewrite: Rewrite): Map<string, string> {
  const linking = statement(db, `SELECT DISTINCT source_id FROM block_links WHERE target ${IN} AND source_kind = ? AND source_id NOT ${IN}`, { pluck: true })
  const texts = linking.all(ids, 'block', apart) as string[]
  rewriteColumn(db, { table: 'blocks', column: 'content', key: 'id' }, texts, rewrite)
  rewriteColumn(db, { table: 'built_rows', column: 'typed', key: 'block_id' }, texts, rewrite)
  const queries = linking.all(ids, 'query', apart) as string[]
  rewriteColumn(db, { table: 'block_search_queries', column: 'query_json', key: 'block_id' }, queries, rewrite)
  const outsideValue = `JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id NOT ${IN}`
  const values = statement(
    db,
    `SELECT DISTINCT v.id FROM block_links l JOIN block_property_values v ON v.id = l.source_id ${outsideValue} AND l.target ${IN} AND l.source_kind = 'value'`,
    { pluck: true },
  ).all(apart, ids) as string[]
  rewriteColumn(db, { table: 'block_property_values', column: 'value', key: 'id' }, values, rewrite)
  const made = statement(db, 'UPDATE blocks SET made_at = ? WHERE id = ?')
  const madeAt = statement(db, `SELECT id, made_at FROM blocks WHERE made_at ${IN} AND id NOT ${IN}`).raw().all(ids, apart) as Array<[string, string]>
  for (const [id, at] of madeAt) made.run(rewrite.id(at), id)
  // A trail's two ends, and what a Trash entry of theirs keeps of what its going changed (`trash.unlinked`, `value_from`).
  const trail = statement(db, 'UPDATE block_trails SET from_id = ?, to_id = ? WHERE block_id = ?')
  const trails = statement(db, `SELECT block_id, from_id, to_id FROM block_trails WHERE (from_id ${IN} OR to_id ${IN}) AND block_id NOT ${IN}`)
    .raw()
    .all(ids, ids, apart) as Array<[string, string | null, string | null]>
  for (const [id, from, to] of trails) trail.run(from === null ? null : rewrite.id(from), to === null ? null : rewrite.id(to), id)
  const entries = statement(db, `SELECT block_id FROM trash WHERE (unlinked IS NOT NULL OR value_from IS NOT NULL) AND block_id NOT ${IN}`, {
    pluck: true,
  }).all(apart) as string[]
  rewriteColumn(db, { table: 'trash', column: 'unlinked', key: 'block_id' }, entries, rewrite)
  rewriteColumn(db, { table: 'trash', column: 'value_from', key: 'block_id' }, entries, rewrite)
  const fields = statement(db, `SELECT v.id, v.ref_block_id FROM block_property_values v ${outsideValue} AND v.ref_block_id ${IN}`)
    .raw()
    .all(apart, ids) as Array<[string, string]>
  return new Map(fields)
}

/** A text column of a table that may name a row of the node, and the column that names its rows. */
interface TextColumn {
  table: 'blocks' | 'built_rows' | 'block_search_queries' | 'block_property_values' | 'trash'
  column: 'content' | 'typed' | 'query_json' | 'value' | 'unlinked' | 'value_from'
  key: 'id' | 'block_id'
}

/** `at.column` rewritten on the rows `keys` name, written only where it changes. */
function rewriteColumn(db: Database, at: TextColumn, keys: readonly string[], rewrite: Rewrite): void {
  if (keys.length === 0) return
  const read = statement(db, `SELECT ${at.key}, ${at.column} FROM ${at.table} WHERE ${at.key} ${IN}`)
  const write = statement(db, `UPDATE ${at.table} SET ${at.column} = ? WHERE ${at.key} = ?`)
  for (const [row, text] of read.raw().all(JSON.stringify(keys)) as Array<[string, string | null]>) {
    if (text === null) continue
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

/** Throws when a row, a place, or a link or a trail of the person's own still names a block of the node, or when the copy's rows `made` are not all in the index. */
function checkCopy(db: Database, ids: string, others: string, made: readonly string[] | null): void {
  const left = statement(
    db,
    `SELECT EXISTS (SELECT 1 FROM blocks WHERE id ${IN}) OR EXISTS (SELECT 1 FROM placements WHERE block_id ${IN})
         OR EXISTS (SELECT 1 FROM placements WHERE parent_id ${IN}) OR EXISTS (SELECT 1 FROM block_links l WHERE l.target ${IN} AND l.source_id NOT ${IN}
           AND NOT EXISTS (SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = l.source_id AND bp.block_id ${IN}))
         OR EXISTS (SELECT 1 FROM block_trails WHERE (from_id ${IN} OR to_id ${IN}) AND block_id NOT ${IN})`,
    { pluck: true },
  ).get(ids, ids, ids, ids, others, others, ids, ids, others)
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

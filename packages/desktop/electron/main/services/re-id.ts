// Rows made again under ids of their own, with what the person's notes say of them pointed at the new ids: the one
// core of the copy kept of a shared node that ended (`kept-copy.ts`, docs/plans/kept-copy.md, step 2) and of a row
// that leaves a shared node (docs/plans/moved-out-row.md, section 6.3). The caller says which rows, which id each
// takes, and which blocks are left as they are.
//
// One write does it all, so the caller holds the transaction. `reIdSteps` yields every 500 rows, so a large write
// can run it in slices.
//
// What the person's notes say of one of the rows, and where each place is found: a link in a row's text or in a
// built row's typed text, in a field's value, or in a search's query (`block_links`); a field holding the row
// (`ref_block_id`); a row made at it (`made_at`); a trail's two ends; what a Trash entry of theirs keeps of what its
// going changed; a place or a pin of it, and a row of theirs placed under it (rows they sent to the Trash, clones of
// their own nodes). Every id the rows take is derived from the old one, a place's and a value's too.
//
// Both callers leave the shared nodes' rows as they are (`sharedRows`), and a field there that held a renumbered row
// keeps naming its old id (`keepNamed`), because what a shared node says reaches everyone in it (backlog #2397).

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, newBlockId } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { quoteIdent } from '../db/sql.js'
import { statement } from '../db/statements.js'
import { settleSharedAt } from '../org-sync/shared-blocks.js'
import type { Ctx } from './context.js'
import { stripOrgLinks } from './org-links.js'
import { fieldRowId } from './tag-fields.js'
import { deleteTaken, insertTaken, readTaken, type Row, type TakenRows } from './taken-rows.js'
import { settleTrashHeld } from './trash-held.js'

/** The rows a slice of the write takes before it may pause. */
const EVERY = 500

/** `IN` the ids bound as JSON at `?`. */
export const IN = 'IN (SELECT value FROM json_each(?))'

/** Placements of the person's own around the rows, read before they go, and the Trash's rows among their blocks. */
interface Around {
  /** A row outside them under one of them: one they sent to the Trash, a clone of a node of theirs. */
  below: Row[]
  /** A place of one of them under a row of their own: their places, their pins. */
  above: Row[]
  trash: Row[]
}

/** How many of the rows a write has done, and what one row's step adds. */
export interface Progress {
  done: number
  step: number
}

/** The parts of the write that differ from one caller to the other. */
interface ReIdParts {
  /** The block what is made is settled under (`insertTaken`). */
  root: string
  /**
   * Which rows are made: all of them (true), none (false, on a computer whose new rows arrived already from another
   * computer of the person's), or the rows listed, the rest having arrived.
   */
  make: boolean | readonly string[]
  /** The parents under which no place of a renumbered row is made again, from the blocks left as they are. */
  not: (apart: readonly string[]) => ReadonlySet<unknown>
  /** What takes the old rows out, where the caller has more to do than `deleteSteps`. */
  drop?: (progress: Progress) => Generator<number, void, void>
  /** Ids the caller knows already, each the old id and its new one: they stand over the ones `idOf` derives. */
  known?: ReadonlyMap<string, string>
  /** The rows read, as they are to be made, still under their old ids. */
  amend?: (taken: TakenRows) => TakenRows
  /** What the errors of its check say: a row left naming an old id, and fewer rows made than went. */
  errors: { named: string; fewer: string }
}

/**
 * The blocks `rows` made again under the ids `idOf` gives: their rows read, the person's notes pointed at the new
 * ids, the old rows and their Trash rows taken out of the index, the new rows made from what was read with every id
 * rewritten, then the places and Trash rows around them. `apart` gives the blocks beside `rows` whose texts, fields
 * and trails are left as they are. It is asked before the write and again for the check. Answers the new id of
 * each block of `rows`.
 *
 * Yields how many of the rows are done after every 500 (a row made again is half done once its old row went and done
 * once its new one is made). Throws, so the caller's write rolls back whole, when a row of the index still names an
 * old id after it, or when fewer rows came back than it made.
 */
export function* reIdSteps(
  ctx: Ctx,
  rows: readonly string[],
  idOf: (id: string) => string,
  apart: () => readonly string[],
  parts: ReIdParts,
): Generator<number, ReadonlyMap<string, string>, void> {
  const { db } = ctx
  const map = new Map(rows.map((id) => [id, parts.known?.get(id) ?? idOf(id)]))
  const ids = JSON.stringify(rows)
  const made = parts.make === true ? rows : parts.make === false ? [] : parts.make
  const read = made.length > 0 ? readTaken(db, parts.root, made) : null
  const taken = read === null ? null : (parts.amend?.(read) ?? read)
  const others = apart()
  // No note of the person's: the rows themselves, and the blocks the caller leaves as they are.
  const skipped = JSON.stringify([...rows, ...others])
  const around = readAround(db, ids, skipped)
  const fields = pointNotes(db, ids, skipped, rewriterOf(map))
  // Every row made takes an id derived from its old one: a block's, a place's, a field's and a value's.
  const own = ownIdsOf([...(taken?.tables ?? []), ['placements', [...around.above, ...around.below]]], map, idOf)
  const rewrite = rewriterOf(new Map([...map, ...own, ...(parts.known ?? [])]))
  // A row is done once its old row went and its new one, if it is made, is there: the steps add up to one row each.
  const progress = { done: 0, step: made.length === 0 ? 1 : rows.length / (rows.length + made.length) }
  yield* parts.drop?.(progress) ?? deleteSteps(db, rows, progress)
  if (taken !== null) yield* insertSteps(db, taken, parts.not(others), rewrite, progress)
  placeAround(db, around, rewrite)
  // A field's node is pointed at the new row once it is there to hold it: the delete set it null.
  const holds = statement(db, 'UPDATE block_property_values SET ref_block_id = ? WHERE id = ?')
  for (const [value, ref] of fields) holds.run(map.get(ref) ?? ref, value)
  ctx.requestOrgSync()
  checkReId(db, ids, JSON.stringify(apart()), made.length > 0 ? made.map((id) => map.get(id) ?? id) : null, parts.errors)
  return map
}

/** The rows `rows` deleted 500 at a time with what they own, then their Trash rows. */
export function* deleteSteps(db: Database, rows: readonly string[], progress: Progress): Generator<number, void, void> {
  for (let from = 0; from < rows.length; from += EVERY) {
    const slice = rows.slice(from, from + EVERY)
    deleteTaken(db, slice)
    progress.done += slice.length * progress.step
    yield Math.floor(progress.done)
  }
  statement(db, `DELETE FROM trash WHERE block_id ${IN}`).run(JSON.stringify(rows))
}

/**
 * The rows of the shared nodes, which a write of the person's own leaves as they are (backlog #2397): the rows each
 * node's file writes, and those sent to the Trash from a place in one, with what hangs under them, which a restore
 * puts back there. A row filed in the Library is its person's own wherever it stands (docs/plans/network.md, rule 9).
 * `leaveOut` is a node whose rows are left out of the answer: the one the kept copy is made of.
 */
export function sharedRows(db: Database, leaveOut: string | null = null): string[] {
  return statement(
    db,
    `WITH RECURSIVE theirs(id) AS (
       SELECT block_id FROM shared_blocks WHERE node_id IS NOT @node
       UNION SELECT p.block_id FROM theirs JOIN placements p ON p.parent_id = theirs.id JOIN trash t ON t.block_id = p.block_id
        WHERE p.id = (SELECT q.id FROM placements q WHERE q.block_id = p.block_id ORDER BY q.created_at, q.rowid LIMIT 1)
          AND NOT EXISTS (SELECT 1 FROM placements f WHERE f.block_id = p.block_id AND f.parent_id = @library)
       UNION SELECT t.block_id FROM theirs JOIN block_properties bp ON bp.block_id = theirs.id
         JOIN block_property_values v ON v.property_id = bp.id JOIN trash t ON t.block_id = v.ref_block_id AND t.root_id IS NOT NULL)
     SELECT id FROM theirs`,
    { pluck: true },
  ).all({ node: leaveOut, library: LIBRARY_BLOCK_ID }) as string[]
}

/**
 * The fields of a shared node's rows (`others`, as JSON) that hold one of the blocks `ids` as their node, which the
 * blocks' delete would empty: each holds the line `[[id:…]]` in a block of its own, as a load reads a value whose
 * node is nowhere (`../org-sync/bare-value-links.ts`). The field still names the old block, and reads as any link to
 * one the person can't open.
 */
export function keepNamed(db: Database, ids: string, others: string): void {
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
 * The new ids for the rows of `tables` that have an id of their own, each derived from its old id (`idOf`), so
 * every computer of the person makes the same ones and a later share of the node meets none of them. A defined
 * field's row takes the id its row reads it under after the renumbering (`fieldRowId`), as a load and the
 * workspace's document give it, so it reads alike after a rebuild too.
 */
export function ownIdsOf(
  tables: ReadonlyArray<readonly [string, Row[]]>,
  map: ReadonlyMap<string, string>,
  idOf: (id: string) => string,
): Array<[string, string]> {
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

/** The rows read, each table's in its order, rewritten and inserted 500 at a time; the places under a row of `not` left out. */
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

/** What `reIdSteps` reads around the rows before they go. */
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
 * The person's own notes pointed at the new ids, each by a plain `UPDATE`, so the links, the labels, the
 * searches and the workspace's document follow by their triggers: the texts, typed texts, values and queries that
 * link to one of the rows, and the rows made at one. The fields that hold one of the rows as their node, by value
 * id, with the row each holds: the caller points them once the new rows are there.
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

/** A text column of a table that may name one of the rows, and the column that names its rows. */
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

/** The places around the rows made again with their ids rewritten, each where its child has no place under that parent yet, and its Trash rows. */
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
    statement(
      db,
      `INSERT OR IGNORE INTO trash (${columns.map((c) => quoteIdent(c)).join(', ')}) SELECT ${columns.map(() => '?').join(', ')} WHERE EXISTS (SELECT 1 FROM blocks WHERE id = ?)`,
    ).run(...Object.values(row), row['block_id'])
  }
}

/** Throws when a row, a place, or a link or a trail of the person's own still names one of the old blocks, or when the new rows `made` are not all in the index. */
function checkReId(db: Database, ids: string, others: string, made: readonly string[] | null, errors: ReIdParts['errors']): void {
  const left = statement(
    db,
    `SELECT EXISTS (SELECT 1 FROM blocks WHERE id ${IN}) OR EXISTS (SELECT 1 FROM placements WHERE block_id ${IN})
         OR EXISTS (SELECT 1 FROM placements WHERE parent_id ${IN}) OR EXISTS (SELECT 1 FROM block_links l WHERE l.target ${IN} AND l.source_id NOT ${IN}
           AND NOT EXISTS (SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = l.source_id AND bp.block_id ${IN}))
         OR EXISTS (SELECT 1 FROM block_trails WHERE (from_id ${IN} OR to_id ${IN}) AND block_id NOT ${IN})`,
    { pluck: true },
  ).get(ids, ids, ids, ids, others, others, ids, ids, others)
  if (left === 1) throw new Error(errors.named)
  if (made === null) return
  const count = statement(db, `SELECT COUNT(*) FROM blocks WHERE id ${IN}`, { pluck: true }).get(JSON.stringify(made)) as number
  if (count !== made.length) throw new Error(errors.fewer)
}

/** How the ids of the renumbered blocks are rewritten: a whole id, a text that holds ids, and a row read from the index. */
export interface Rewrite {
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
 * The rewrite through `map`: each UUID in a text found by its shape and swapped when the map holds it. An id in
 * it that isn't UUID-shaped is swapped where a text holds it exactly as a link's target or a JSON string, and
 * where a column holding an id holds it whole, so a word of the same letters in a row's text stays as it is.
 */
export function rewriterOf(map: ReadonlyMap<string, string>): Rewrite {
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

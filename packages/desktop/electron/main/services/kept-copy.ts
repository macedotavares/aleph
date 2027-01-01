// The copy a member keeps of a node someone else shared, once it ends for them (docs/plans/kept-copy.md, step 2):
// the node's rows made again in the index under ids of their own, an ordinary node of the person's, and what the
// person's own notes said of the node pointed at the copy. The shared node itself leaves the index whole.
//
// One write does it all, so a copy is made whole or not at all: the caller holds the transaction, in one turn below
// 500 rows and as a long write in slices from there (`keepCopySteps` yields every 500 rows). The ids come from the
// caller (`copyIdOf` in `../sharing/kept-copy-id.ts`), so every computer of the person makes the same copy. The
// workspace's document holds no record of a shared block (`../document/adopt-shared.ts`): the copy's rows reach it
// as new records through the index's triggers, and deleting the shared rows writes nothing to it. The rows are made
// again, and the person's notes pointed at them, by `re-id.ts`.
//
// A row of another shared node is no note of the person's: what it says reaches everyone in that node, whoever wrote
// it. So an ending leaves its list, text, fields and trails as they are, naming the node that ended (backlog #2397).

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, newBlockId } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'
import { settleSharedAt } from '../org-sync/shared-blocks.js'
import type { Ctx } from './context.js'
import { fileIfOrphaned, fileUnplacedRows, liveAmong, reconcileLibraryFiling } from './library-filing.js'
import { stripOrgLinks } from './org-links.js'
import { deleteSteps, IN, reIdSteps, type Progress } from './re-id.js'
import { settleTrashHeld } from './trash-held.js'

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
 * The copy made as a large write's steps (`write-line.ts`): the shared node's rows made again under the copy's ids
 * (`idOf`, `reIdSteps` in `re-id.ts`), with the node's rows and its room taken out of the index, and the copy filed
 * in the Library when it has no place (`fileCopy`). `rows` false is for a computer whose copy's rows arrived already
 * from another computer of the person's (the plan's decision 11): it makes no row, and points what it alone still
 * holds at the copy.
 *
 * Yields how many of the node's rows are done after every 500 (a row is half done once its old row went and done
 * once its copy is made). Throws, so the caller's write rolls back whole, when a row of the index still names an
 * old id after it, or when the copy holds fewer rows than the node did.
 */
export function* keepCopySteps(ctx: Ctx, node: string, idOf: (id: string) => string, rows: boolean): Generator<number, void, void> {
  const { db } = ctx
  const blocks = blocksOf(db, node)
  const map = yield* reIdSteps(ctx, blocks, idOf, () => rowsOfOthers(db, node), {
    root: node,
    make: rows,
    // The node's home, and the lists of other shared nodes.
    not: (others) => new Set([SHARED_BLOCK_ID, ...others]),
    drop: (progress) => dropSteps(db, node, blocks, progress),
    what: 'The kept copy',
  })
  fileCopy(ctx, map.get(node) ?? node)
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

/** The node's rows deleted with what they own and their Trash rows (`deleteSteps`), then its room. */
function* dropSteps(db: Database, node: string, blocks: readonly string[], progress: Progress): Generator<number, void, void> {
  keepNamed(db, JSON.stringify(blocks), JSON.stringify(rowsOfOthers(db, node)))
  yield* deleteSteps(db, blocks, progress)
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

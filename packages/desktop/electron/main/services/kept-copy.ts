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
//
// A row the person sent to the Trash from the node is still the node's row, and every other member holds it under its
// old id, in the node or in their Trash. So it takes a copy id with the node's rows, and a restore brings it back into
// the copy under that id (docs/plans/moved-out-row.md, decision 15). A row in the Trash that went there from another
// shared node stays that node's, under its own id.

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'
import { joined, joinsOf } from './joined-copies.js'
import { fileIfOrphaned, fileUnplacedRows, liveAmong, reconcileLibraryFiling } from './library-filing.js'
import { deleteSteps, keepNamed, reIdSteps, sharedRows, type Progress } from './re-id.js'
import { trashedUnder } from './taken-out.js'
import { inIndex } from './taken-rows.js'

/** The blocks of the shared node `node`: its own block and every row its file writes. */
function blocksOf(db: Database, node: string): string[] {
  return statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id = ?', { pluck: true }).all(node) as string[]
}

/** The rows in the Trash that went there from `node`, whose rows are `blocks`, those of another shared node left out. */
function trashedFrom(db: Database, node: string, blocks: readonly string[]): string[] {
  const trashed = trashedUnder(db, blocks)
  if (trashed.length === 0) return trashed
  const others = new Set(sharedRows(db, node))
  return trashed.filter((id) => !others.has(id))
}

/**
 * Whether the person's index holds anything of theirs that needs the node: the outline holds it, or a pin, a link, a
 * search, a field or a trail of theirs names one of its rows, those in the Trash with the rest. A row in the Trash
 * keeps nothing by itself, whoever deleted it, and what it says is the node's (backlog #2287): a node they only opened
 * leaves with nothing kept, and its rows in the Trash go with it.
 */
export function keptByIndex(db: Database, node: string): boolean {
  const blocks = blocksOf(db, node)
  if (blocks.length === 0) return false
  if (liveAmong(db, [node]).has(node)) return true
  const rows = [...blocks, ...trashedFrom(db, node, blocks)]
  const named = statement(
    db,
    `SELECT EXISTS (SELECT 1 FROM placements WHERE parent_id = @pins AND block_id ${IN_R})
         OR EXISTS (SELECT 1 FROM block_links l WHERE l.target ${IN_R} AND ${FROM_OUTSIDE})
         OR EXISTS (SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
                     WHERE v.ref_block_id ${IN_R} AND bp.block_id NOT ${IN_R})
         OR EXISTS (SELECT 1 FROM block_trails WHERE (from_id ${IN_R} OR to_id ${IN_R}) AND block_id NOT ${IN_R})`,
    { pluck: true },
  ).get({ pins: FAVORITES_BLOCK_ID, ids: JSON.stringify(rows) })
  return named === 1
}

/** `IN` the node's blocks, bound as JSON at `@ids`. */
const IN_R = 'IN (SELECT value FROM json_each(@ids))'

/** A link's source outside the node: a row's text or query, or a value of a row's field. */
const FROM_OUTSIDE = `CASE l.source_kind WHEN 'value' THEN EXISTS (
    SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = l.source_id AND bp.block_id NOT ${IN_R})
  ELSE l.source_id NOT ${IN_R} END`

/**
 * The copy made as a large write's steps (`write-line.ts`): the shared node's rows, and the rows the person sent to
 * the Trash from it (`trashedUnder`), made again under the copy's ids (`idOf`, `reIdSteps` in `re-id.ts`), with the
 * node's rows and its room taken out of the index, and the copy filed in the Library when it has no place
 * (`fileCopy`). `rows` false is for a computer whose copy's rows arrived already from another computer of the
 * person's (the plan's decision 11): it makes none of the node's rows, and points what it alone still holds at the
 * copy. A row in its Trash whose copy didn't arrive is made still: the Trash can differ between two computers until
 * their logs meet. The rows made name the person's copies of the nodes that ended before this one (`joined-copies.ts`).
 *
 * Yields how many of the node's rows are done after every 500 (a row is half done once its old row went and done
 * once its copy is made), the rows in the Trash counted in with them. Throws, so the caller's write rolls back whole,
 * when a row of the index still names an old id after it, or when the copy holds fewer rows than the node did.
 */
export function* keepCopySteps(ctx: Ctx, node: string, idOf: (id: string) => string, rows: boolean): Generator<number, void, void> {
  const { db } = ctx
  const blocks = blocksOf(db, node)
  const trashed = trashedFrom(db, node, blocks)
  const all = [...blocks, ...trashed]
  const joins = yield* joinsOf(db, all)
  const makes = rows ? all : trashed.filter((id) => !inIndex(db, idOf(id)))
  const steps = reIdSteps(ctx, all, idOf, () => sharedRows(db, node), {
    root: node,
    make: makes.filter((id) => !joins.lines.has(id)),
    amend: (taken) => joined(db, taken, joins),
    known: joins.copies,
    // The node's home, and the lists of other shared nodes.
    not: (apart) => new Set([SHARED_BLOCK_ID, ...apart]),
    drop: (progress) => dropSteps(db, node, all, progress),
    errors: { named: 'The kept copy left a row naming the shared node.', fewer: 'The kept copy holds fewer rows than the shared node.' },
  })
  for (;;) {
    const step = steps.next()
    if (step.done === true) {
      fileCopy(ctx, step.value.get(node) ?? node)
      reconcileLibraryFiling(ctx, ...joins.places.flatMap(({ block_id: id }) => joins.copies.get(String(id)) ?? []))
      return
    }
    // Told as a share of the node's rows, the total the caller gives a long write (`rowsOf` in `../sharing/endings.ts`).
    yield Math.floor((step.value * blocks.length) / all.length)
  }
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
 * The shared node `node` taken out of the index whole, with nothing kept: its rows and what they own, those that went
 * to the Trash from it, and its room. The caller holds the transaction and has lifted the guard.
 */
export function dropSharedNode(ctx: Ctx, node: string): void {
  const blocks = blocksOf(ctx.db, node)
  for (const _ of dropSteps(ctx.db, node, [...blocks, ...trashedFrom(ctx.db, node, blocks)], { done: 0, step: 1 }));
  ctx.requestOrgSync()
}

/** The node's rows `rows` deleted with what they own and their Trash rows (`deleteSteps`), then its room. */
function* dropSteps(db: Database, node: string, rows: readonly string[], progress: Progress): Generator<number, void, void> {
  const ids = JSON.stringify(rows)
  const others = JSON.stringify(sharedRows(db, node))
  keepNamed(db, ids, others)
  leavePrivate(db, ids, others)
  yield* deleteSteps(db, rows, progress)
  statement(db, 'DELETE FROM shared_nodes WHERE node_id = ?').run(node)
  statement(db, 'DELETE FROM shared_rooms WHERE node_id = ?').run(node)
  statement(db, 'DELETE FROM shared_trash_waiting WHERE node_id = ?').run(node)
}

/**
 * The places the node's rows `ids` have in the lists of other shared nodes' rows (`others`, both as JSON) kept as
 * private places there, in the write that deletes them: that node's document still lists them, and its next
 * projection finds them as it would have made them. The private places in the node's own lists go with it.
 */
function leavePrivate(db: Database, ids: string, others: string): void {
  statement(db, 'DELETE FROM private_places WHERE parent_id IN (SELECT value FROM json_each(?))').run(ids)
  statement(
    db,
    `INSERT OR IGNORE INTO private_places (parent_id, block_id, position)
     SELECT p.parent_id, p.block_id, p.position FROM json_each(@ids) j CROSS JOIN placements p ON p.block_id = j.value
      WHERE p.parent_id IN (SELECT value FROM json_each(@others)) AND p.block_id NOT IN (SELECT block_id FROM trash)
      ORDER BY p.position, p.rowid`,
  ).run({ ids, others })
}

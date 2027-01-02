// A row that leaves a shared node takes ids of its own (docs/plans/moved-out-row.md, sections 6.1 to 6.4): one id
// names one node with one owner, and every other member keeps the old id in their Trash and their History.
//
// A take-out runs inside the gesture's own write, at its end: a move out of the node (`movePlacement`), or a restore
// whose place in the node is gone (`restoreBlock`). The rows are made again under derived ids by the kept copy's core
// (`reIdSteps` in `re-id.ts`), and the person's own notes are pointed at them. Nothing inside a shared node changes,
// nor a row in the Trash that went there from one (backlog #2397): a field there that held a moved row holds the line
// that names its old id (`keepNamed`). A move marks the old root in `shared_taken_out`, which is how the person's
// other computers hear of it.
//
// The person's other computers hear of a take-out twice, in either order (section 6.6): the node's document drops
// the row, and the workspace's document brings the new rows with the mark. A row the mark names leaves the index
// outright when the node's document drops it (`dropTakenOut`), and a row the node's document sent to the Trash before
// the mark came goes from the Trash for good once it comes (`../sharing/endings.ts`, `settle`).
//
// Each take-out's mark is an entry of its own, and it records the point of the node's document where the row left
// (docs/plans/taken-out-marks.md). Any of the person's computers stamps a mark that has no point the first time its
// copy of the node's document holds no record of the row. A stamped mark whose point the document includes, and whose
// row the document holds again, is stale: the row came back into the node after it left, and the mark goes
// (`settleMarks`, which the node's rows run in `../sharing/translate.ts` before the applier's every pass).
//
// A take-back is its reverse, which only an Undo runs: the rows get their old ids back, with what was typed in them
// since, and the gesture's inverse follows in the same transaction.
//
// Neither ever runs with the guard lifted (`asSharing`): a take of another member's change, and the kept copy's own
// write, never renumber a row (decision 12).

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, now as clockNow, type Placement, type TakenOut, type Unwrapped } from '@aleph/shared'
import { dropMark, marksOf, markTakenOut, sharedNodeOf, sharedRoomOf, sharesAny, stampMark, unmarkTakenOut } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { takenOutIdOf } from '../sharing/kept-copy-id.js'
import { AppError, toPlacement, type Ctx, type PlacementRow } from './context.js'
import { deleteSteps, IN, keepNamed, ownIdsOf, reIdSteps, sharedRows, type Progress } from './re-id.js'
import { isLifted } from './shared-guard.js'
import type { Row } from './taken-rows.js'
import { runSteps } from './write-line.js'

/** What a take-out will do, read before the gesture writes. */
export interface TakeOutPlan {
  /** The shared node the rows leave. */
  node: string
  /** The row that leaves, at the root of the rows. */
  root: string
  /** True for a move, which marks the root in `shared_taken_out`; false for a restore. */
  move: boolean
  /** Every block that takes a new id: the root first. */
  rows: string[]
  /** The new id of each old one, a block's, a place's, a field row's or a value's. */
  idOf: (id: string) => string
  /** What the take-out will answer, read from the rows as they stand (`unwrapped` is the gesture's to give). */
  takenOut: TakenOut
}

/** The first place of a block, as the Trash and the shared rows read where a row went from. */
const FIRST_PLACE = 'SELECT id, parent_id FROM placements WHERE block_id = ? ORDER BY created_at, rowid LIMIT 1'

/**
 * The plan of the move of the place `placementId`, whose block is `blockId`, under `newParentId`, where the row
 * leaves its shared node: a row of the node, which isn't the node itself, moved under a parent that is no row of the
 * node. Null for every other move, and always while the guard is lifted or in a workspace that shares nothing.
 */
export function moveTakesOut(db: Database, placementId: string, blockId: string, newParentId: string | null): TakeOutPlan | null {
  if (isLifted(db) || !sharesAny(db)) return null
  const node = sharedNodeOf(db, blockId)
  if (node === null || node === blockId) return null
  if (newParentId !== null && sharedNodeOf(db, newParentId) === node) return null
  return planOf(db, node, blockId, placementId)
}

/**
 * The plan of the restore of the row `blockId` from the Trash, where the row may become the person's own: its first
 * place stands under a row in the Trash, and the rows in the Trash above it lead up to a live row of a shared node.
 * Most such rows go back to their parent in the Trash and stay the node's, so the restore runs the plan only for a
 * row it brought back live, which it files in the Library (`restoreBlock`). Null for a row filed in the Library
 * already, for one whose parent is live (it goes back where it was), and always while the guard is lifted or in a
 * workspace that shares nothing.
 */
export function restoreTakesOut(db: Database, blockId: string): TakeOutPlan | null {
  if (isLifted(db) || !sharesAny(db)) return null
  const trashed = statement(db, 'SELECT 1 FROM trash WHERE block_id = ? AND root_id IS NULL').get(blockId)
  const filed = statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(blockId, LIBRARY_BLOCK_ID)
  if (trashed === undefined || filed !== undefined) return null
  const first = statement(db, FIRST_PLACE).get(blockId) as { id: string; parent_id: string | null } | undefined
  if (first?.parent_id == null || !inTrash(db, first.parent_id)) return null
  const node = cameFrom(db, first.parent_id)
  return node === null ? null : planOf(db, node, blockId, null)
}

const inTrash = (db: Database, id: string): boolean => statement(db, 'SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined

/** The shared node the row `id` in the Trash went there from: the first live row up its first places, when a node holds it. */
function cameFrom(db: Database, id: string): string | null {
  const seen = new Set<string>()
  for (let at: string | null = id; at !== null && !seen.has(at); ) {
    if (!inTrash(db, at)) return sharedNodeOf(db, at)
    seen.add(at)
    at = (statement(db, FIRST_PLACE).get(at) as { parent_id: string | null } | undefined)?.parent_id ?? null
  }
  return null
}

/** The plan for the rows that leave `node` with `root`: by the move of its place `moving`, or by a restore when null. */
function planOf(db: Database, node: string, root: string, moving: string | null): TakeOutPlan {
  const under = nodeRowsUnder(db, node, root)
  const rows = [...under, ...trashedUnder(db, under)]
  const held = sharedRoomOf(db, node)
  const [room, stay] = held === null ? [node, 0] : [held.room, held.stay]
  // The first count whose ids the index holds none of: a row taken out before, and brought back by another member, takes other ids.
  const taken = statement(db, `SELECT EXISTS (SELECT 1 FROM blocks WHERE id ${IN})`, { pluck: true })
  let n = 0
  while (taken.get(JSON.stringify(rows.map((id) => takenOutIdOf(room, stay, id, n)))) === 1) n++
  const idOf = (id: string): string => takenOutIdOf(room, stay, id, n)
  const plan = { node, root, move: moving !== null, rows, idOf }
  return { ...plan, takenOut: pairsOf(db, plan, moving) }
}

/**
 * `root` and every block under it that is a block of `node`: its rows, and the values of their fields that the node's
 * file writes. Each block's node is read by its key: a join on the node's blocks let the planner walk all of them for
 * each row, 3.3 s at 5,000 rows.
 */
function nodeRowsUnder(db: Database, node: string, root: string): string[] {
  return statement(
    db,
    `WITH RECURSIVE under(id) AS (
       SELECT @root
       UNION SELECT p.block_id FROM under JOIN placements p ON p.parent_id = under.id
        WHERE (SELECT s.node_id FROM shared_blocks s WHERE s.block_id = p.block_id) = @node
       UNION SELECT v.ref_block_id FROM under JOIN block_properties bp ON bp.block_id = under.id
         JOIN block_property_values v ON v.property_id = bp.id WHERE (SELECT s.node_id FROM shared_blocks s WHERE s.block_id = v.ref_block_id) = @node)
     SELECT id FROM under`,
    { pluck: true },
  ).all({ root, node }) as string[]
}

/**
 * The rows in the Trash whose first place is under one of `rows`, with the rows held under them and the nodes their
 * fields held, leaving out one filed in the Library: they went to the Trash from where `rows` stand, as the shared
 * rows read them (`sharedRows`). None of `rows` is in the answer. The kept copy reads it too, for the rows sent to the
 * Trash from the node that ends (`kept-copy.ts`).
 */
export function trashedUnder(db: Database, rows: readonly string[]): string[] {
  if (rows.length === 0) return []
  return statement(
    db,
    `WITH RECURSIVE under(id) AS (
       SELECT value FROM json_each(@rows)
       UNION SELECT p.block_id FROM under JOIN placements p ON p.parent_id = under.id JOIN trash t ON t.block_id = p.block_id
        WHERE p.id = (SELECT q.id FROM placements q WHERE q.block_id = p.block_id ORDER BY q.created_at, q.rowid LIMIT 1)
          AND NOT EXISTS (SELECT 1 FROM placements f WHERE f.block_id = p.block_id AND f.parent_id = @library)
       UNION SELECT t.block_id FROM under JOIN block_properties bp ON bp.block_id = under.id
         JOIN block_property_values v ON v.property_id = bp.id JOIN trash t ON t.block_id = v.ref_block_id AND t.root_id IS NOT NULL)
     SELECT id FROM under WHERE id NOT IN (SELECT value FROM json_each(@rows))`,
    { pluck: true },
  ).all({ rows: JSON.stringify(rows), library: LIBRARY_BLOCK_ID }) as string[]
}

/**
 * The parents among `apart` under which no place of a renumbered row is made again: the rows left in `node` and the
 * rows in the Trash that went there from a shared node. A place under a row of another shared node stays, since the
 * row moved there.
 */
function leftBehind(db: Database, node: string, apart: readonly string[]): Set<string> {
  const others = new Set(statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id != ?', { pluck: true }).all(node) as string[])
  return new Set(apart.filter((id) => !others.has(id)))
}

/** The shared rows beside the plan's, which the write leaves as they are. */
function apartOf(db: Database, rows: readonly string[]): string[] {
  const planned = new Set(rows)
  return sharedRows(db).filter((id) => !planned.has(id))
}

/**
 * Every pair of ids the plan changes, read from the rows as they stand. `moving` is the place a move is about to
 * take out of the node: it is read as a place the rows keep.
 */
function pairsOf(db: Database, plan: Omit<TakeOutPlan, 'takenOut'>, moving: string | null): TakenOut {
  const { rows, idOf } = plan
  const ids = JSON.stringify(rows)
  const blocks = rows.map((id) => [id, idOf(id)] as const)
  const map = new Map(blocks)
  const behind = leftBehind(db, plan.node, apartOf(db, rows))
  const places = statement(db, `SELECT * FROM placements WHERE block_id ${IN} OR parent_id ${IN} ORDER BY rowid`).all(ids, ids) as Row[]
  const gone = ({ id, parent_id: parent }: Row): boolean => id !== moving && typeof parent === 'string' && behind.has(parent)
  const fields = statement(db, `SELECT * FROM block_properties WHERE block_id ${IN} ORDER BY rowid`).all(ids) as Row[]
  const values = statement(
    db,
    `SELECT v.* FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id ${IN} ORDER BY v.rowid`,
  ).all(ids) as Row[]
  const kept = ownIdsOf([['placements', places.filter((row) => !gone(row))]], map, idOf)
  const root = plan.root
  // A restore's place in the Library, which its take-back takes away: the plan is read before the restore files one.
  const filed = plan.move ? undefined : places.find((row) => row['block_id'] === root && row['parent_id'] === LIBRARY_BLOCK_ID)?.['id']
  // The root's place: the one the move takes out, or the one the restore leaves it in (the Library's entry).
  const rootPlace = places.find((row) => row['block_id'] === root && (row['id'] === moving || !gone(row)))?.['id']
  const place = typeof rootPlace === 'string' ? rootPlace : ''
  return {
    node: plan.node,
    root: [root, idOf(root)],
    place: [place, idOf(place)],
    blocks,
    places: kept,
    others: ownIdsOf(
      [
        ['block_properties', fields],
        ['block_property_values', values],
      ],
      map,
      idOf,
    ),
    unwrapped: null,
    dropped: placesNamed(
      db,
      places.filter(gone).map(({ id }) => id),
    ),
    ...(typeof filed === 'string' ? { filed } : {}),
  }
}

/** The placements `ids`, as a move answers one. */
function placesNamed(db: Database, ids: readonly unknown[]): Placement[] {
  if (ids.length === 0) return []
  const rows = statement(db, `SELECT id, block_id, parent_id, position, created_at, is_reference FROM placements WHERE id ${IN} ORDER BY rowid`).all(
    JSON.stringify(ids),
  ) as PlacementRow[]
  return rows.map(toPlacement)
}

/**
 * The take-out, at the end of the gesture's write, in its transaction: the plan's rows made again under their new
 * ids, the person's notes pointed at them, a field of a shared node that held one of them kept naming its old id,
 * and a move marked in `shared_taken_out`. Answers what it changed, read after the gesture wrote, with `unwrapped`,
 * the wrapper the move left empty. Throws, so the gesture rolls back whole, when a row of the index still names an
 * old id outside the shared nodes, or when fewer rows came back than went.
 */
export function takeOut(ctx: Ctx, plan: TakeOutPlan, unwrapped: Unwrapped | null): TakenOut {
  const { db } = ctx
  const { rows } = plan
  const apart = (): string[] => apartOf(db, rows)
  const out: TakenOut = { ...pairsOf(db, plan, null), unwrapped }
  runSteps(
    reIdSteps(ctx, rows, plan.idOf, apart, {
      root: plan.root,
      make: true,
      not: (others) => leftBehind(db, plan.node, others),
      drop: (progress) => dropSteps(db, rows, apart, progress),
      known: new Map([...out.blocks, ...out.places, ...out.others]),
      errors: { named: 'The take-out left a row naming an old id.', fewer: 'The take-out made fewer rows than it took.' },
    }),
  )
  if (plan.move) markTakenOut(db, plan.node, plan.root, clockNow())
  if (out.dropped?.length === 0) delete out.dropped
  return out
}

/** The old rows deleted (`deleteSteps`), once each field of a shared node that holds one holds the line that names it. */
function* dropSteps(db: Database, rows: readonly string[], apart: () => readonly string[], progress: Progress): Generator<number, void, void> {
  keepNamed(db, JSON.stringify(rows), JSON.stringify(apart()))
  yield* deleteSteps(db, rows, progress)
}

/**
 * The take-out `t` taken back, for the undo of its gesture, whose inverse the caller runs next in the same
 * transaction: the rows get their old ids again as they stand now, with what was typed in them since, the person's
 * notes are pointed back at them, and the places the take-out dropped are put back. A row added under the copy since
 * keeps its id. Refused, with nothing written, when an old id is in the index again (another member restored the
 * row into the node meanwhile) or a new one isn't. A restore's place in the Library goes, since the row had none there
 * before it (`filed`). Every mark of the old root goes, this take-out's and any older
 * one's: the old ids are absent from the index, so every other mark of the row is stale already.
 */
export function takeBack(ctx: Ctx, t: TakenOut): void {
  const { db } = ctx
  const olds = t.blocks.map(([old]) => old)
  const news = t.blocks.map(([, now]) => now)
  const count = statement(db, `SELECT COUNT(*) FROM blocks WHERE id ${IN}`, { pluck: true })
  if (count.get(JSON.stringify(olds)) !== 0 || count.get(JSON.stringify(news)) !== news.length) {
    throw AppError.invalidInput('The row is back in its shared node another way.')
  }
  const back = new Map([...t.blocks, ...t.places, ...t.others].map(([old, now]) => [now, old]))
  runSteps(
    reIdSteps(
      ctx,
      news,
      (id) => back.get(id) ?? id,
      () => apartOf(db, news),
      {
        root: t.root[1],
        make: true,
        not: () => new Set(),
        known: back,
        errors: { named: 'The take-back left a row naming a new id.', fewer: 'The take-back made fewer rows than it took.' },
      },
    ),
  )
  const place = statement(db, 'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)')
  for (const p of t.dropped ?? []) place.run(p.id, p.blockId, p.parentId, p.position, p.createdAt, p.isReference ? 1 : 0)
  // A restore filed the row in the Library, where it had no place: the place goes, wherever it stands now, so the
  // Trash holds the node's entry again and a redo takes the row out under the same new ids (`restoreTakesOut`).
  if (t.filed !== undefined) statement(db, 'DELETE FROM placements WHERE id = ?').run(t.filed)
  unmarkTakenOut(db, t.node, t.root[0])
  ctx.requestOrgSync()
}

/**
 * `run` on the block `blockId`, or, given a take-out `t`, on its old root after the take-back of `t`, in one
 * transaction: the undo of a restore that took a row out of a shared node (`trash_block`, `unrestore_from_trash`).
 */
export function withTakeBack<T>(ctx: Ctx, t: TakenOut | undefined, blockId: string, run: (blockId: string) => T): T {
  if (t === undefined) return run(blockId)
  return ctx.db.transaction(() => {
    takeBack(ctx, t)
    return run(t.root[0])
  })()
}

/**
 * The row `root`, which the person moved out of `node` on another of their computers, gone from this index outright
 * as the node's document drops it, as on the computer that moved it: the row, the node's rows under it and the rows
 * in the Trash that went there from under them. It goes to no Trash, since a Trash entry would show the person a
 * delete they never made (decision 8). The node's applier runs it, with the guard lifted.
 */
export function dropTakenOut(db: Database, node: string, root: string): void {
  const under = nodeRowsUnder(db, node, root)
  runSteps(deleteSteps(db, [...under, ...trashedUnder(db, under)], { done: 0, step: 0 }))
}

/** What `settleMarks` reads of a shared node's document. */
export interface MarkReading {
  /** Whether the document holds a record of the row `id`. */
  has(id: string): boolean
  /** The document's point now, as a mark keeps it. */
  point(): string
  /** Whether the document holds every operation the point names. */
  includes(point: string): boolean
}

/**
 * The marks of the shared node `node` brought in line with its document, as `reading` reads it
 * (docs/plans/taken-out-marks.md, decisions 3 to 5): a mark with no point, whose row the document holds no record of,
 * takes the document's point now, since the row had left by then; a stamped mark whose point the document includes,
 * and whose row it holds again, goes, since the row came back. A mark whose point the document doesn't include stays,
 * as does one with no point whose row the document still holds. Only the stamped marks of `rows` are judged (all of
 * them when it's null). The writes go in one transaction, and none opens when the node has no marks. Whether it wrote.
 */
export function settleMarks(db: Database, node: string, reading: MarkReading, rows: readonly string[] | null): boolean {
  const marks = marksOf(db, node, rows)
  // A node with no marks to ask about opens no transaction: most takes of most nodes have none.
  if (marks.length === 0) return false
  return db.transaction(() => {
    let point: string | null = null
    let wrote = false
    for (const mark of marks) {
      const held = reading.has(mark.block_id)
      if (mark.point === null) {
        if (held) continue
        point ??= reading.point()
        stampMark(db, node, mark.block_id, mark.id, point)
        wrote = true
      } else if (held && reading.includes(mark.point)) {
        dropMark(db, node, mark.block_id, mark.id)
        wrote = true
      }
    }
    return wrote
  })()
}

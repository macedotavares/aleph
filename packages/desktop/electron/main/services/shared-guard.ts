// What a block of a node shared with other people takes
// (docs/plans/shared-node.md, D41). A shared node takes what travels to the
// other members through the node's own document: a change to a row's text,
// and, from SN2, a row made under one of its rows, a row moved inside it, and
// a row sent to the Trash or brought back, and rows pasted or duplicated in it
// that carry no tag and no field. A change that didn't travel would
// leave the members' copies apart, so the services that tag, or set a
// property, a note, a task state, a kind, an icon or a cover refuse a shared
// block here, as `assertFrameStays` refuses a year of the Calendar, and so do
// the ones that move a row into a shared node or out of one, or give a shared
// row a second place. A member who can only view is refused every change.
// The window rings and shows the toast before it draws anything; a connection
// reaches the services directly, so the rule is held here.
//
// A shared block is one a shared node's file writes (`shared_blocks`,
// `../org-sync/shared-blocks.ts`). The shared node's own places in the outline
// are the member's: each is a link line in a file of theirs, kept by the
// workspace's document, so a member places the node, moves it and takes a
// place of it away as they would any row (D34). A member may take away their
// last place of a node someone else shared, whether they can edit or only
// view, and the node stays in Network (docs/plans/network.md, rule 20). The
// owner's last place stays until they stop sharing, since their node with no
// place could be reached from nowhere. A shared node itself never goes to the
// Trash: a delete of it, or of its owner's last place, is refused in words of
// its own (backlog #2229), which the window takes further for the owner
// (`src/lib/shared-delete.ts`).

import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, SHARED_ENDED, SHARED_NODE_STAYS, SHARED_NOT_YET, SHARED_VIEW_ONLY, type SharedLock } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { NO_PLACE, isTheirs, sharedAmong, sharedNodeOf, sharesAny } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { AppError } from './context.js'

export { sharedNodeOf } from '../db/shared-rows.js'

interface Db {
  db: Database
}

/** What a refused gesture says: the toast's words, which the window matches (`src/lib/shared-lock.ts`). */
export { SHARED_NOT_YET }

/** Refuses a gesture on `ids`, in the words for what this person may do: a node marked `ended` says that their copy is being made, and someone who can only view is told that. */
function refuse(db: Database, ...ids: string[]): never {
  if (ids.some((id) => standingOf(db, id)?.state === 'ended')) throw AppError.invalidInput(SHARED_ENDED)
  throw AppError.invalidInput(ids.some((id) => sharedLockOf(db, id) === 'none') ? SHARED_VIEW_ONLY : SHARED_NOT_YET)
}

/** How the index holds the shared node `id` is a block of: this person's role in it, and `ended` once it is no longer shared with them. Null for a block that isn't shared. */
function standingOf(db: Database, id: string): { role: string | null; state: string } | null {
  const node = sharedNodeOf(db, id)
  if (node === null) return null
  const held = statement(db, 'SELECT role, state FROM shared_nodes WHERE node_id = ?').get(node) as { role: string | null; state: string } | undefined
  return held ?? { role: null, state: 'found' }
}

/** Refuses a delete of a shared node itself, whatever this person may do in it, and of the last place an owner's node has in their outline. */
function refuseDelete(): never {
  throw AppError.invalidInput(SHARED_NODE_STAYS)
}

/**
 * What changes the shared block `id` takes: `text`, a change to its text and
 * to the rows under it, for a member who can edit; `none`, for a member who
 * can view, and for a node marked `ended`, while this person's copy of it is
 * made. Null for a block that isn't shared, which takes every change.
 */
export function sharedLockOf(db: Database, id: string): SharedLock | null {
  const held = standingOf(db, id)
  if (held === null) return null
  return held.role === 'view' || held.state === 'ended' ? 'none' : 'text'
}

const passing = new WeakMap<Database, number>()

/**
 * `run` with the guard lifted on `db`: the sharing service's own writes, which
 * bring a shared node's rows into the index from its document and take them
 * out again. Nothing a person's gesture reaches runs inside it.
 */
export function asSharing<T>(db: Database, run: () => T): T {
  passing.set(db, (passing.get(db) ?? 0) + 1)
  try {
    return run()
  } finally {
    passing.set(db, (passing.get(db) ?? 1) - 1)
  }
}

const lifted = (db: Database): boolean => (passing.get(db) ?? 0) > 0

/**
 * Whether the guard is lifted on `db`: a write of the sharing service's own is running (`asSharing`). A row that
 * leaves a shared node in such a write keeps its ids (docs/plans/moved-out-row.md, decision 12).
 */
export function isLifted(db: Database): boolean {
  return lifted(db)
}

/**
 * Those of `ids` no shared node holds, in their order: the rows a change to a
 * tag's setup reaches (docs/plans/network.md, rule 35). Every id while the
 * guard is lifted. A statement that writes them itself has `notSharedSql`
 * (`../db/shared-rows.ts`).
 */
export function withoutShared(db: Database, ids: readonly string[]): string[] {
  if (ids.length === 0 || lifted(db) || !sharesAny(db)) return [...ids]
  const shared = sharedAmong(db, ids)
  return ids.filter((id) => !shared.has(id))
}

/** Whether `id` is a shared block, or the Shared node that holds the shared nodes. */
function isShared(db: Database, id: string): boolean {
  return id === SHARED_BLOCK_ID || sharedNodeOf(db, id) !== null
}

/**
 * Refuse a change to any of `ids` that is a shared block: every change but
 * one to its text. An id that is null or names no block is passed over, for
 * the caller's own check to answer.
 */
export function assertNotShared(ctx: Db, ids: Iterable<string | null | undefined>): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db)) return
  const asked = [...ids].filter((id) => id != null)
  if (asked.includes(SHARED_BLOCK_ID) || sharedAmong(db, asked).size > 0) refuse(db, ...asked)
}

/**
 * Reads which of `ids` are shared blocks, in one read, for a write that then
 * checks each block in its turn: a selection tagged, trashed or given a
 * field. It refuses nothing; each block's own check does, and finds its
 * answer kept, and so does the read that says whether a row leaves a shared
 * node or joins one (`settleSharedAt`), which runs with the guard lifted too.
 * Outside a transaction it keeps nothing, and does nothing.
 */
export function askShared(ctx: Db, ids: readonly string[]): void {
  const { db } = ctx
  if (db.inTransaction && sharesAny(db)) sharedAmong(db, ids)
}

/**
 * `askShared` for a write that names places: the block and the parent of each
 * of `placementIds`, read in one read and asked about in another.
 */
export function askSharedPlaces(ctx: Db, placementIds: readonly string[]): void {
  const { db } = ctx
  if (!db.inTransaction || !sharesAny(db)) return
  const rows = statement(db, 'SELECT block_id, parent_id FROM placements WHERE id IN (SELECT value FROM json_each(?))')
    .raw()
    .all(JSON.stringify(placementIds)) as Array<[string, string | null]>
  sharedAmong(
    db,
    rows.flat().filter((id) => id !== null),
  )
}

/**
 * Refuse a write of the text of the Shared node, and of a shared block a
 * member can only view (or one marked `ended`). A member who can edit writes
 * any text in a shared row, whatever it holds: links and mentions travel with
 * the text (docs/plans/shared-node.md, D41), so a text that gains or loses a
 * link, a date or a number, which changes the content kind the index derives
 * from it (`blocks.type`), is a change to text like any other (#2457). A
 * change of the row's own kind is no text: `setBlockKind` refuses it in a
 * shared row (`assertNotShared`) before any text that goes with it is written.
 */
export function assertSharedTextMayChange(ctx: Db, id: string): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db)) return
  if (id === SHARED_BLOCK_ID) refuse(db)
  if (sharedLockOf(db, id) === 'none') refuse(db, id)
}

/** Refuse a change to the field row `fieldId` (a `block_properties` row) of a shared block. */
export function assertFieldNotShared(ctx: Db, fieldId: string | null | undefined): void {
  const { db } = ctx
  if (fieldId == null || lifted(db) || !sharesAny(db)) return
  assertNotShared(ctx, [statement(db, 'SELECT block_id FROM block_properties WHERE id = ?', { pluck: true }).get(fieldId) as string | undefined])
}

/** Refuse a change to the value `valueId` of a shared block's field. */
export function assertValueNotShared(ctx: Db, valueId: string | null | undefined): void {
  const { db } = ctx
  if (valueId == null || lifted(db) || !sharesAny(db)) return
  assertFieldNotShared(ctx, statement(db, 'SELECT property_id FROM block_property_values WHERE id = ?', { pluck: true }).get(valueId) as string | undefined)
}

/** Refuse a change to `id` when it is a shared block, or a row that stands under one: a row out of the Trash, a row an undo makes again. */
export function assertNotInsideShared(ctx: Db, id: string | null | undefined): void {
  const { db } = ctx
  if (id == null || lifted(db) || !sharesAny(db)) return
  if (isShared(db, id)) refuse(db, id)
  assertNotShared(ctx, statement(db, 'SELECT parent_id FROM placements WHERE block_id = ?', { pluck: true }).all(id) as Array<string | null>)
}

/**
 * Refuse a row made under `parentId` when that is the Shared node, or a shared
 * block of a node this person can only view. A member who can edit makes a row
 * under a shared row as under any other, and the row is the node's (SN2).
 */
export function assertSharedRowMade(ctx: Db, parentId: string | null | undefined): void {
  const { db } = ctx
  if (parentId == null || lifted(db) || !sharesAny(db)) return
  if (parentId === SHARED_BLOCK_ID) refuse(db)
  if (sharedLockOf(db, parentId) === 'none') refuse(db, parentId)
}

/**
 * Refuse the shared node `id` itself (in the words of a delete that waits for
 * SN4 step 3), the Shared node, and a row of a shared node this person can
 * only view: a row sent to the Trash. A member who can edit sends a row of
 * the node there, and it leaves the node for everyone.
 */
export function assertSharedRowGoes(ctx: Db, id: string): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db)) return
  if (id === SHARED_BLOCK_ID) refuse(db)
  const node = sharedNodeOf(db, id)
  if (node === id) refuseDelete()
  if (node !== null && sharedLockOf(db, id) === 'none') refuse(db, id)
}

/**
 * Refuse a change to `id` when it is a shared node or the Shared node, and
 * when it is a row of a shared node, or stands under one, that this person can
 * only view: a row out of the Trash, a row an undo makes again or takes away.
 */
export function assertSharedRowReturns(ctx: Db, id: string | null | undefined): void {
  const { db } = ctx
  if (id == null || lifted(db) || !sharesAny(db)) return
  if (id === SHARED_BLOCK_ID || sharedNodeOf(db, id) === id) refuse(db, id)
  const parents = (statement(db, 'SELECT parent_id FROM placements WHERE block_id = ?', { pluck: true }).all(id) as Array<string | null>).filter(
    (parent) => parent !== null,
  )
  if (parents.includes(SHARED_BLOCK_ID)) refuse(db)
  if ([id, ...parents].some((block) => sharedLockOf(db, block) === 'none')) refuse(db, id, ...parents)
}

/**
 * Refuse the rows a paste or a Duplicate made under `parentId` when it stands
 * in a shared node and any of them carries a tag or a field, or holds a row
 * that does: those don't travel yet (SN3), as `plainUnder` says of a row moved
 * in. `made`: the rows the paste made at the top, in the index by now; `tagged`:
 * whether it queued a tag for any row it made, which it adds last. The parent
 * itself was asked first (`assertSharedRowMade`), so a member who can only view
 * never gets this far.
 */
export function assertSharedRowsPlain(ctx: Db, parentId: string, made: readonly string[], tagged: boolean): void {
  const { db } = ctx
  if (made.length === 0 || lifted(db) || !sharesAny(db) || sharedNodeOf(db, parentId) === null) return
  if (tagged || made.some((id) => !plainUnder(db, id))) refuse(db, parentId)
}

/**
 * Refuse a place of `blockId` made under `parentId` when the place would be
 * inside a shared node, or would place a shared row. The shared node itself
 * is placed in the member's outline as any row is.
 */
export function assertSharedPlaceMade(ctx: Db, blockId: string, parentId: string | null): void {
  if (!lifted(ctx.db) && sharesAny(ctx.db)) ownPlaceOf(ctx.db, blockId, parentId)
}

/**
 * The shared node a place of `blockId` under `parentId` is the own place of,
 * in the member's outline: null for a block that isn't shared. Refused for a
 * place inside a shared node, and for a place of a row of one.
 */
function ownPlaceOf(db: Database, blockId: string, parentId: string | null): string | null {
  if (parentId !== null && isShared(db, parentId)) refuse(db, parentId)
  const node = blockId === SHARED_BLOCK_ID ? '' : sharedNodeOf(db, blockId)
  if (node !== null && node !== blockId) refuse(db, blockId)
  return node
}

/**
 * Whether the move of the place `blockId` has under `fromParentId` to
 * `toParentId` is one a member who can edit makes (SN2): a place inside a
 * shared node moved inside it (a row of the node, or a line that links to a
 * block from outside it), a row of the node moved out of it, which leaves the
 * node for everyone, and a row of the member's own moved into it, which joins
 * it. Never a shared node's own place, never a row with a second place, and
 * never into a node a row that carries a tag or a field, or holds one that does.
 */
function movesAsRow(db: Database, blockId: string, fromParentId: string | null, toParentId: string | null): boolean {
  if (fromParentId === null || toParentId === null || [blockId, fromParentId, toParentId].includes(SHARED_BLOCK_ID)) return false
  const from = sharedNodeOf(db, fromParentId)
  const to = sharedNodeOf(db, toParentId)
  if (from === null && to === null) return false
  // The place is a row of the node it stands in, or of no node: never a shared node's own, never a row of another node.
  const row = sharedNodeOf(db, blockId)
  if (row !== null && (row === blockId || row !== from)) return false
  if ([fromParentId, toParentId].some((parent) => sharedLockOf(db, parent) === 'none')) return false
  if (from === to) return true
  // A line that links to a block from outside the node leaves it as any place does, and goes into no other node.
  if (row === null && from !== null) return to === null
  // Into a node, the row and the rows under it are plain: a tag or a field would stay on this computer alone.
  if (to !== null && !plainUnder(db, blockId)) return false
  // Out of the node or into it, the row has this one place: a second would be a link no other member holds.
  return (statement(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', { pluck: true }).get(blockId) as number) === 1
}

/**
 * Whether `blockId` and every row under it carry no tag and no field: those
 * don't travel yet (SN3), and a row that joined a shared node with one would
 * keep it on this computer alone.
 */
function plainUnder(db: Database, blockId: string): boolean {
  const carries = statement(
    db,
    `WITH RECURSIVE below(id) AS (SELECT ? UNION SELECT p.block_id FROM below JOIN placements p ON p.parent_id = below.id)
     SELECT 1 FROM below
     WHERE EXISTS (SELECT 1 FROM block_tags t WHERE t.block_id = below.id) OR EXISTS (SELECT 1 FROM block_properties f WHERE f.block_id = below.id)
     LIMIT 1`,
  ).get(blockId)
  return carries === undefined
}

/**
 * Refuse a move of the place `blockId` has under `fromParentId` that a member
 * who can edit doesn't make as a row's (`movesAsRow`): one end inside a
 * shared node this person can only view, a row with a second place moved
 * across a node's edge, a shared node moved into another. The shared node's
 * own place moves as any row's does.
 */
export function assertSharedPlaceMoves(ctx: Db, blockId: string, fromParentId: string | null, toParentId: string | null): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db)) return
  if (movesAsRow(db, blockId, fromParentId, toParentId)) return
  if (fromParentId !== null && isShared(db, fromParentId)) refuse(db, fromParentId)
  assertSharedPlaceMade(ctx, blockId, toParentId)
}

/**
 * Whether the place `blockId` has under `parentId` is inside a shared node
 * this person edits: a row of that node, or a line that links to a block from
 * outside it. Never the place of a shared node itself.
 */
function insideEdited(db: Database, blockId: string, parentId: string | null): boolean {
  const within = parentId === null ? null : sharedNodeOf(db, parentId)
  if (within === null || blockId === within || sharedLockOf(db, parentId ?? '') === 'none') return false
  const row = sharedNodeOf(db, blockId)
  return row === null || row === within
}

/**
 * Refuse a delete of the row at the place `blockId` has under `parentId` as
 * `assertSharedPlaceGoes` refuses a place taken away, but for a place inside a
 * shared node this person edits: the delete then sends the row to the Trash,
 * or takes one of its places away, and each is asked about in its turn.
 */
export function assertSharedRenderingGoes(ctx: Db, blockId: string, parentId: string | null): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db) || insideEdited(db, blockId, parentId)) return
  assertSharedPlaceGoes(ctx, blockId, parentId)
}

/** The parents under which a shared node's place is none of its own in the outline: a pin is none either. */
const NOT_ITS_OWN = NO_PLACE

/**
 * Refuse taking away the place `blockId` has under `parentId` when it is the
 * last place a shared row has in its node (the row goes to the Trash, it is
 * never left with no place), when it is inside a shared node this person can
 * only view, when the row is another node's, or when it is the last place a
 * node this person shares has in their outline; a node someone else shared
 * may lose its last place. A member who can edit takes away a line that links
 * to a block from outside the node, and one of two places a row has in it.
 */
export function assertSharedPlaceGoes(ctx: Db, blockId: string, parentId: string | null): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db)) return
  if (insideEdited(db, blockId, parentId)) {
    const node = sharedNodeOf(db, blockId)
    const places = statement(db, 'SELECT COUNT(*) FROM placements p JOIN shared_blocks s ON s.block_id = p.parent_id WHERE p.block_id = ? AND s.node_id = ?', {
      pluck: true,
    })
    if (node === null || (places.get(blockId, node) as number) > 1) return
  }
  if (ownPlaceOf(db, blockId, parentId) === null) return
  // The node's own places: under a parent of the person's, neither its home nor the Library's entry nor a pin.
  const own = statement(
    db,
    `SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id IS NOT NULL AND parent_id NOT IN (${NOT_ITS_OWN.map((id) => `'${id}'`).join(', ')})`,
    { pluck: true },
  ).get(blockId) as number
  const pin = parentId === FAVORITES_BLOCK_ID || parentId === LIBRARY_BLOCK_ID
  // A node someone else shared stays in Network without a place. One marked `ended` keeps its last place while this
  // person's copy of it is made, since the copy takes the places the node has (docs/plans/kept-copy.md).
  if (!pin && own <= 1 && (!isTheirs(db, blockId) || standingOf(db, blockId)?.state === 'ended')) refuseDelete()
}

/** `assertSharedPlaceGoes` for the placement `placementId`: one that isn't there is passed over. */
export function assertSharedPlacementGoes(ctx: Db, placementId: string): void {
  const { db } = ctx
  if (lifted(db) || !sharesAny(db)) return
  const row = statement(db, 'SELECT block_id, parent_id FROM placements WHERE id = ?').get(placementId) as
    | { block_id: string; parent_id: string | null }
    | undefined
  if (row !== undefined) assertSharedPlaceGoes(ctx, row.block_id, row.parent_id)
}

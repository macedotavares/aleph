// The rows of `shared_blocks`, read for the services' guard
// (`services/shared-guard.ts`) and the document's reader
// (`document/reader.ts`): whether the workspace shares a node at all, and
// which shared node a block belongs to. And the rows of `shared_rooms`: each
// shared node's room, whose the node is and the stay of it this computer
// holds; and the rows by which the person's computers tell each other which
// stays they accepted (`shared_stays`), which ended (`shared_stays_ended`) and
// which rows the person moved out of a node (`shared_taken_out`).
//
// Inside a transaction each answer is read once and kept by the transaction's
// unit (`./transaction-units.ts`), which is what makes a write of a thousand
// rows ask once where each row's service asks in turn. A workspace that
// shares nothing answers every question of a transaction with one read; one
// that shares reads each block once, and a list of blocks in one read
// (`sharedAmong`). Outside a transaction nothing is kept, and each question
// reads the table.
//
// `shared_blocks` has one writer, `fillSharedBlocks`
// (`../org-sync/shared-blocks.ts`), which calls `forgetShared` after it
// writes, so a transaction that shares a node and then changes a row reads
// the table again. `services/shared-guard-cost.test.ts` fails when another
// file writes the table. `setSharedRoom` calls it too, since a room's row
// says whose its node is.

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { statement } from './statements.js'
import { unitOf } from './transaction-units.js'

/** Whether the workspace shares a node, and whether it holds a node someone else shared (`sharedKinds`). */
export interface Shares {
  /** Whether `shared_blocks` holds a row. */
  any: boolean
  /** Whether a room says someone else shared its node (`shared_rooms.theirs`). */
  theirs: boolean
}

/** What a transaction read of `shared_blocks` and `shared_rooms`. */
interface Kept {
  /** What the workspace shares; null until asked. */
  shares: Shares | null
  /** Each block asked about, with its shared node; null for one that isn't shared. */
  nodes: Map<string, string | null>
}

const kept = new WeakMap<object, Kept>()

/** What the transaction `db` is in has read; null outside one. */
function keptOf(db: Database): Kept | null {
  const unit = unitOf(db)
  if (unit === null) return null
  let held = kept.get(unit)
  if (held === undefined) {
    held = { shares: null, nodes: new Map() }
    kept.set(unit, held)
  }
  return held
}

/** What the transaction `db` is in read of `shared_blocks` and of whose the nodes are is dropped: the caller wrote one of them. */
export function forgetShared(db: Database): void {
  const unit = unitOf(db)
  if (unit !== null) kept.delete(unit)
}

/**
 * Whether the workspace shares a node, and whether it holds a node someone else shared, in one statement: the one read
 * a transaction makes in a workspace that shares none. Both are asked together because just after a rebuild a node
 * someone else shared may have its room and no row in `shared_blocks` yet.
 */
export function sharedKinds(db: Database): Shares {
  const held = keptOf(db)
  if (held?.shares != null) return held.shares
  const [any, theirs] = statement(db, 'SELECT EXISTS (SELECT 1 FROM shared_blocks), EXISTS (SELECT 1 FROM shared_rooms WHERE theirs = 1)').raw().get() as [
    number,
    number,
  ]
  const shares = { any: any === 1, theirs: theirs === 1 }
  if (held !== null) held.shares = shares
  return shares
}

/** Whether the workspace shares a node: the one read a transaction makes in a workspace that shares none. */
export function sharesAny(db: Database): boolean {
  return sharedKinds(db).any
}

/** The shared node `id` is a block of: its own id for the node itself; null for a block that isn't shared. */
export function sharedNodeOf(db: Database, id: string): string | null {
  const held = keptOf(db)
  const known = held?.nodes.get(id)
  if (known !== undefined) return known
  if (held?.shares?.any === false) return null
  const node = (statement(db, 'SELECT node_id FROM shared_blocks WHERE block_id = ?', { pluck: true }).get(id) as string | undefined) ?? null
  held?.nodes.set(id, node)
  return node
}

/** Whether two blocks are of the same shared node. */
export function sharedTogether(db: Database, one: string, other: string): boolean {
  if (!sharesAny(db)) return false
  const node = sharedNodeOf(db, one)
  return node !== null && sharedNodeOf(db, other) === node
}

/**
 * The shared blocks among `ids`, each with its node: one read for every id
 * the transaction has not asked about, however many there are.
 */
export function sharedAmong(db: Database, ids: readonly string[]): Map<string, string> {
  const held = keptOf(db)
  const out = new Map<string, string>()
  if (held?.shares?.any === false) return out
  const unknown: string[] = []
  for (const id of new Set(ids)) {
    const known = held?.nodes.get(id)
    if (known === undefined) unknown.push(id)
    else if (known !== null) out.set(id, known)
  }
  if (unknown.length === 1) {
    const [id] = unknown as [string]
    const node = sharedNodeOf(db, id)
    if (node !== null) out.set(id, node)
    return out
  }
  if (unknown.length === 0) return out
  const rows = statement(db, 'SELECT block_id, node_id FROM shared_blocks WHERE block_id IN (SELECT value FROM json_each(?))')
    .raw()
    .all(JSON.stringify(unknown)) as Array<[string, string]>
  for (const id of unknown) held?.nodes.set(id, null)
  for (const [id, node] of rows) {
    held?.nodes.set(id, node)
    out.set(id, node)
  }
  return out
}

/**
 * The condition that no shared node holds the block `column` names, for a
 * write a tag's setup sends to every row that carries the tag or copies a row
 * of its Template: a shared node's rows are the same for everyone in it, and
 * one person's setup leaves them alone (docs/plans/network.md, rule 35).
 */
export const notSharedSql = (column: string): string => `${column} NOT IN (SELECT block_id FROM shared_blocks)`

/**
 * The parents that give a node someone else shared no place in the person's outline (`theirsHomeSql`), and no owner's
 * node one either (`../services/shared-guard.ts`): its home, the Library, and Favorites, since a pin is a shortcut and
 * no place (docs/plans/network-1-people.md, 1b.1, point 5; backlog #2245, answer 1).
 */
export const NO_PLACE = [SHARED_BLOCK_ID, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID] as const

/**
 * The one rule of a node someone else shared with this person (docs/plans/network.md, rules 13, 14 and 17;
 * docs/plans/network-1-people.md, section 5): the Shared node is its home in the index, and gives it no place in
 * their outline. Nor does the Library, the register Aleph keeps, where nobody places anything, nor a pin. This is the condition
 * that the step from the block `block` up to its parent `parent`, two SQL expressions, is such a step. A walk that
 * asks what the outline holds leaves it out (`../services/library-filing.ts`, `liveBlocks` and `liveAmong`), so the
 * node counts as theirs only through a place they gave it, and `../services/shared-placed.ts` names the nodes with
 * none for the readers that walk nothing. A node this person shares (`theirs` 0) keeps its home's place, as before.
 */
const theirsHomeSql = (block: string, parent: string): string =>
  `(${parent} IN (${NO_PLACE.map((id) => `'${id}'`).join(', ')}) AND ${block} IN (SELECT node_id FROM shared_rooms WHERE theirs = 1))`

/**
 * `theirsHomeSql` as a walk adds it to the condition of a step, ` AND NOT (…)`: nothing in a workspace that holds no
 * node someone else shared, so its walks run the statements they ran before, and a transaction asks once which it is.
 */
export function exceptTheirsHomeSql(db: Database, block: string, parent: string): string {
  return holdsTheirs(db) ? ` AND NOT ${theirsHomeSql(block, parent)}` : ''
}

/** Whether the workspace holds a node someone else shared: the one read of a workspace that shares nothing answers it. */
function holdsTheirs(db: Database): boolean {
  return sharedKinds(db).theirs
}

/** The nodes someone else shared with this person, as their rooms say (`shared_rooms.theirs`). */
export function theirsNodes(db: Database): string[] {
  if (!holdsTheirs(db)) return []
  return statement(db, 'SELECT node_id FROM shared_rooms WHERE theirs = 1 ORDER BY node_id', { pluck: true }).all() as string[]
}

/**
 * Each block of the nodes someone else shared with this person, with its node: the node itself from its room, which an
 * index built again from the files holds before its rows, and its rows from `shared_blocks`. One statement, and none
 * more in a workspace that holds no such node.
 */
export function theirsBlocks(db: Database): Map<string, string> {
  if (!holdsTheirs(db)) return new Map()
  const rows = statement(
    db,
    `SELECT node_id, node_id FROM shared_rooms WHERE theirs = 1
     UNION SELECT s.block_id, s.node_id FROM shared_blocks s JOIN shared_rooms r ON r.node_id = s.node_id AND r.theirs = 1`,
  )
    .raw()
    .all() as Array<[string, string]>
  return new Map(rows)
}

/** Whether someone else shared the node `nodeId` with this person. A workspace that holds no such node reads nothing more. */
export function isTheirs(db: Database, nodeId: string): boolean {
  if (!holdsTheirs(db)) return false
  return statement(db, 'SELECT 1 FROM shared_rooms WHERE node_id = ? AND theirs = 1').get(nodeId) !== undefined
}

/**
 * A shared node's room as the index holds it (`shared_rooms`): the key the
 * room is named for, its relay's address and when it was opened, which is
 * what `.aleph/shared/<node>.json` holds in the folder. With them, whose the
 * node is: the owner's person key (null where this computer doesn't know it
 * yet), and whether someone else shared it with this person
 * (docs/plans/network-1-people.md, 1b.1). The row is this computer's own: the
 * person's other computers learn of the node from its stays
 * (`shared_stays`, which the workspace's document carries), and a take writes
 * the row from them (`../document/adopt-shared.ts`). `stay` is the stay of the node this
 * computer holds: the number of the grant that began the person's membership
 * (`../sharing/kept-copy-id.ts`, `stayOf`), and 0 for a node they share
 * (docs/plans/accepted-stay.md).
 */
export interface SharedRoom {
  room: string
  relay: string
  openedAt: string
  owner: string | null
  theirs: boolean
  stay: number
}

/** The room of the shared node `nodeId`, or null where the index holds none. */
export function sharedRoomOf(db: Database, nodeId: string): SharedRoom | null {
  const row = statement(db, 'SELECT room, relay, opened_at AS openedAt, owner, theirs, stay FROM shared_rooms WHERE node_id = ?').get(nodeId) as
    | (Omit<SharedRoom, 'theirs'> & { theirs: number })
    | undefined
  return row === undefined ? null : { ...row, theirs: row.theirs === 1 }
}

/**
 * The stay of the shared node `nodeId` this computer holds, where the index holds that node in `room`; null where it
 * holds another room or none. What a member's computer judges its place against (`../sharing/standing.ts`), and what
 * names a copy's ids when the stay ends (docs/plans/accepted-stay.md, R2 and decision 10).
 */
export function heldStay(db: Database, nodeId: string, room: string): number | null {
  const row = sharedRoomOf(db, nodeId)
  return row?.room === room ? row.stay : null
}

/**
 * The room the index holds the shared node `nodeId` in, and its owner where the room's row names one: a computer
 * learns the owner with the room, from the workspace's document. `ended` where the index marks the node ended, whose
 * room it keeps until the copy is made (`../sharing/manifest.ts`, `markEnded`). Null where the index holds no room for it.
 */
export function sharedCopyOf(db: Database, nodeId: string): { room: string; owner: string | null; ended: boolean } | null {
  const row = statement(
    db,
    "SELECT r.room, r.owner, EXISTS (SELECT 1 FROM shared_nodes n WHERE n.node_id = r.node_id AND n.state = 'ended') AS ended FROM shared_rooms r WHERE r.node_id = ?",
  ).get(nodeId) as { room: string; owner: string | null; ended: number } | undefined
  return row === undefined ? null : { room: row.room, owner: row.owner, ended: row.ended === 1 }
}

/** The room of the shared node `nodeId` written where the index holds none, or another. Whose the node is may change with it. */
export function setSharedRoom(db: Database, nodeId: string, room: SharedRoom): void {
  statement(
    db,
    `INSERT INTO shared_rooms (node_id, room, relay, opened_at, owner, theirs, stay) VALUES (@node, @room, @relay, @openedAt, @owner, @theirs, @stay)
     ON CONFLICT(node_id) DO UPDATE SET room = excluded.room, relay = excluded.relay, opened_at = excluded.opened_at,
       owner = excluded.owner, theirs = excluded.theirs, stay = excluded.stay
     WHERE room IS NOT excluded.room OR relay IS NOT excluded.relay OR opened_at IS NOT excluded.opened_at
       OR owner IS NOT excluded.owner OR theirs IS NOT excluded.theirs OR stay IS NOT excluded.stay`,
  ).run({ node: nodeId, room: room.room, relay: room.relay, openedAt: room.openedAt, owner: room.owner, theirs: room.theirs ? 1 : 0, stay: room.stay })
  forgetShared(db)
}

/**
 * The room of the shared node `nodeId` written as `setSharedRoom` writes it, and the stay it names recorded as held by
 * this person (`shared_stays`, docs/plans/accepted-stay.md, 6.2): each only where it reads differently, so a write of a
 * room that stands changes nothing the workspace's document hears of. The stay's row says to the person's other
 * computers that they accepted this stay, or for stay 0 that they shared the node.
 */
export function holdStay(db: Database, nodeId: string, room: SharedRoom): void {
  setSharedRoom(db, nodeId, room)
  statement(
    db,
    `INSERT INTO shared_stays (node_id, room, stay, relay, opened_at, owner, theirs) VALUES (@node, @room, @stay, @relay, @openedAt, @owner, @theirs)
     ON CONFLICT(node_id, room, stay) DO UPDATE SET relay = excluded.relay, opened_at = excluded.opened_at, owner = excluded.owner, theirs = excluded.theirs
     WHERE relay IS NOT excluded.relay OR opened_at IS NOT excluded.opened_at OR owner IS NOT excluded.owner OR theirs IS NOT excluded.theirs`,
  ).run({ node: nodeId, room: room.room, stay: room.stay, relay: room.relay, openedAt: room.openedAt, owner: room.owner, theirs: room.theirs ? 1 : 0 })
}

/**
 * The stay `stay` of the node `nodeId` in `room` marked ended for this person (`shared_stays_ended`), with whether they
 * chose it: a leave, or their own stop. A mark that stands is kept as it is. A mark is the one thing that ends a stay on
 * the person's other computers (docs/plans/accepted-stay.md, decision 8).
 */
export function endStay(db: Database, nodeId: string, room: string, stay: number, byChoice: boolean): void {
  statement(db, 'INSERT OR IGNORE INTO shared_stays_ended (node_id, room, stay, by_choice) VALUES (?, ?, ?, ?)').run(nodeId, room, stay, byChoice ? 1 : 0)
}

/** The mark that the stay `stay` of `nodeId` in `room` ended taken away: only the Undo of a stop does it (`../sharing/held-stop.ts`). */
export function unendStay(db: Database, nodeId: string, room: string, stay: number): void {
  statement(db, 'DELETE FROM shared_stays_ended WHERE node_id = ? AND room = ? AND stay = ?').run(nodeId, room, stay)
}

/** The mark that the stay `stay` of `nodeId` in `room` ended, with whether the person chose it; null where none stands. */
export function stayEnding(db: Database, nodeId: string, room: string, stay: number): { byChoice: boolean } | null {
  const byChoice = statement(db, 'SELECT by_choice FROM shared_stays_ended WHERE node_id = ? AND room = ? AND stay = ?', { pluck: true }).get(
    nodeId,
    room,
    stay,
  ) as number | undefined
  return byChoice === undefined ? null : { byChoice: byChoice === 1 }
}

/**
 * The stay a node is in now, among `stays` that no mark ends: the one of the room opened last, and in that room the
 * highest number (docs/plans/accepted-stay.md, R4). Null where none is left. The take reads it from the workspace's
 * document (`../document/adopt-shared.ts`) and an ending from the index (`roomFromStays`).
 */
export function currentStay(stays: readonly SharedRoom[]): SharedRoom | null {
  let best: SharedRoom | null = null
  for (const stay of stays) {
    if (best === null || stay.openedAt > best.openedAt || (stay.openedAt === best.openedAt && stay.stay > best.stay)) best = stay
  }
  return best
}

/**
 * The room's row of the node `nodeId` written from its current stay (`currentStay`) where the index holds no room for
 * it: after an ending, a later stay the person accepted on another computer is followed here. Whether it wrote.
 */
export function roomFromStays(db: Database, nodeId: string): boolean {
  if (sharedRoomOf(db, nodeId) !== null) return false
  const rows = statement(
    db,
    `SELECT s.room, s.relay, s.opened_at AS openedAt, s.owner, s.theirs, s.stay FROM shared_stays s WHERE s.node_id = ?
     AND NOT EXISTS (SELECT 1 FROM shared_stays_ended e WHERE e.node_id = s.node_id AND e.room = s.room AND e.stay = s.stay)`,
  ).all(nodeId) as Array<Omit<SharedRoom, 'theirs'> & { theirs: number }>
  const current = currentStay(rows.map((row) => ({ ...row, theirs: row.theirs === 1 })))
  if (current === null) return false
  setSharedRoom(db, nodeId, current)
  return true
}

/**
 * The row `block` marked as moved out of the shared node `node` by this person (`shared_taken_out`,
 * docs/plans/moved-out-row.md, section 6.3): it took ids of its own, and the old ones leave their computers. The
 * workspace's document carries the mark, which is how their other computers hear of it. Each call is a new entry, with
 * no point yet (docs/plans/taken-out-marks.md).
 */
export function markTakenOut(db: Database, node: string, block: string, at: number): void {
  statement(db, 'INSERT INTO shared_taken_out (node_id, block_id, id, taken_at, point) VALUES (?, ?, ?, ?, NULL)').run(node, block, randomUUID(), at)
}

/** Every mark that `block` was moved out of `node` taken away, of which a row can hold several: only the take-back of that move does it. */
export function unmarkTakenOut(db: Database, node: string, block: string): void {
  statement(db, 'DELETE FROM shared_taken_out WHERE node_id = ? AND block_id = ?').run(node, block)
}

/**
 * Whether a mark says the person moved the row `block` out of the shared node `node`, which may hold several: read by
 * the table's key, since the node's applier asks it of each row that leaves the node (`../sharing/shared-lists.ts`,
 * `letGo`).
 */
export function isTakenOut(db: Database, node: string, block: string): boolean {
  return statement(db, 'SELECT 1 FROM shared_taken_out WHERE node_id = ? AND block_id = ?').get(node, block) !== undefined
}

/** The rows moved out of a node that the index still holds in the Trash, each at its root there and named once, however many marks it holds. */
export function takenOutTrash(db: Database): string[] {
  return statement(db, 'SELECT DISTINCT o.block_id FROM shared_taken_out o JOIN trash t ON t.block_id = o.block_id WHERE t.root_id IS NULL', {
    pluck: true,
  }).all() as string[]
}

/**
 * The marks of `node` there is something to ask about: each with no point, and each stamped one whose row is in `rows`
 * (every stamped one when `rows` is null).
 */
export function marksOf(db: Database, node: string, rows: readonly string[] | null): Array<{ id: string; block_id: string; point: string | null }> {
  return statement(
    db,
    `SELECT id, block_id, point FROM shared_taken_out
     WHERE node_id = @node AND (point IS NULL OR @rows IS NULL OR block_id IN (SELECT value FROM json_each(@rows)))`,
  ).all({ node, rows: rows === null ? null : JSON.stringify(rows) }) as Array<{ id: string; block_id: string; point: string | null }>
}

/** `point`, the version of the node's document that holds the drop, written into one mark. */
export function stampMark(db: Database, node: string, block: string, id: string, point: string): void {
  statement(db, 'UPDATE shared_taken_out SET point = ? WHERE node_id = ? AND block_id = ? AND id = ?').run(point, node, block, id)
}

/** One mark taken away, and no other of its row. */
export function dropMark(db: Database, node: string, block: string, id: string): void {
  statement(db, 'DELETE FROM shared_taken_out WHERE node_id = ? AND block_id = ? AND id = ?').run(node, block, id)
}

// The rows of `shared_blocks`, read for the services' guard
// (`services/shared-guard.ts`) and the document's reader
// (`document/reader.ts`): whether the workspace shares a node at all, and
// which shared node a block belongs to.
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
// file writes the table.

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID, SHARED_BLOCK_ID } from '@aleph/org'
import { statement } from './statements.js'
import { unitOf } from './transaction-units.js'

/** What a transaction read of `shared_blocks`. */
interface Kept {
  /** Whether the table holds a row; null until asked. */
  any: boolean | null
  /** Each block asked about, with its shared node; null for one that isn't shared. */
  nodes: Map<string, string | null>
  /** Whether a node someone else shared is among them (`shared_nodes.theirs`); null until asked. */
  theirs: boolean | null
}

const kept = new WeakMap<object, Kept>()

/** What the transaction `db` is in has read; null outside one. */
function keptOf(db: Database): Kept | null {
  const unit = unitOf(db)
  if (unit === null) return null
  let held = kept.get(unit)
  if (held === undefined) {
    held = { any: null, nodes: new Map(), theirs: null }
    kept.set(unit, held)
  }
  return held
}

/** What the transaction `db` is in read of `shared_blocks` and of whose the nodes are is dropped: the caller wrote one of them. */
export function forgetShared(db: Database): void {
  const unit = unitOf(db)
  if (unit !== null) kept.delete(unit)
}

/** Whether the workspace shares a node: the one read a transaction makes in a workspace that shares none. */
export function sharesAny(db: Database): boolean {
  const held = keptOf(db)
  if (held !== null && held.any !== null) return held.any
  const any = statement(db, 'SELECT 1 FROM shared_blocks LIMIT 1').get() !== undefined
  if (held !== null) held.any = any
  return any
}

/** The shared node `id` is a block of: its own id for the node itself; null for a block that isn't shared. */
export function sharedNodeOf(db: Database, id: string): string | null {
  const held = keptOf(db)
  const known = held?.nodes.get(id)
  if (known !== undefined) return known
  if (held?.any === false) return null
  const node = (statement(db, 'SELECT node_id FROM shared_blocks WHERE block_id = ?', { pluck: true }).get(id) as string | undefined) ?? null
  held?.nodes.set(id, node)
  return node
}

/**
 * The shared blocks among `ids`, each with its node: one read for every id
 * the transaction has not asked about, however many there are.
 */
export function sharedAmong(db: Database, ids: readonly string[]): Map<string, string> {
  const held = keptOf(db)
  const out = new Map<string, string>()
  if (held?.any === false) return out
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
 * The one rule of a node someone else shared with this person (docs/plans/network.md, rules 13, 14 and 17;
 * docs/plans/network-1-people.md, section 5): the Shared node is its home in the index, and gives it no place in
 * their outline. Nor does the Library, the register Aleph keeps, where nobody places anything. This is the condition
 * that the step from the block `block` up to its parent `parent`, two SQL expressions, is such a step. A walk that
 * asks what the outline holds leaves it out (`../services/library-filing.ts`, `liveBlocks` and `liveAmong`), so the
 * node counts as theirs only through a place they gave it, and `../services/shared-placed.ts` names the nodes with
 * none for the readers that walk nothing. A node this person shares (`theirs` 0) keeps its home's place, as before.
 */
const theirsHomeSql = (block: string, parent: string): string =>
  `(${parent} IN ('${SHARED_BLOCK_ID}', '${LIBRARY_BLOCK_ID}') AND ${block} IN (SELECT node_id FROM shared_nodes WHERE theirs = 1))`

/**
 * `theirsHomeSql` as a walk adds it to the condition of a step, ` AND NOT (…)`: nothing in a workspace that holds no
 * node someone else shared, so its walks run the statements they ran before, and a transaction asks once which it is.
 */
export function exceptTheirsHomeSql(db: Database, block: string, parent: string): string {
  return holdsTheirs(db) ? ` AND NOT ${theirsHomeSql(block, parent)}` : ''
}

/** Whether the workspace holds a node someone else shared: the one read of a workspace that shares nothing answers it. */
function holdsTheirs(db: Database): boolean {
  if (!sharesAny(db)) return false
  const held = keptOf(db)
  if (held !== null && held.theirs !== null) return held.theirs
  const theirs = statement(db, 'SELECT 1 FROM shared_nodes WHERE theirs = 1 LIMIT 1').get() !== undefined
  if (held !== null) held.theirs = theirs
  return theirs
}

/** The nodes someone else shared with this person, as the sharing service marked them (`shared_nodes.theirs`). */
export function theirsNodes(db: Database): string[] {
  if (!holdsTheirs(db)) return []
  return statement(db, 'SELECT node_id FROM shared_nodes WHERE theirs = 1 ORDER BY node_id', { pluck: true }).all() as string[]
}

/** Marks the shared node `nodeId` as someone else's, or as this person's own: the row is made where the index holds none. */
export function setTheirs(db: Database, nodeId: string, theirs: boolean): void {
  statement(
    db,
    `INSERT INTO shared_nodes (node_id, theirs) VALUES (@node, @theirs)
     ON CONFLICT(node_id) DO UPDATE SET theirs = excluded.theirs WHERE theirs IS NOT excluded.theirs`,
  ).run({ node: nodeId, theirs: theirs ? 1 : 0 })
  forgetShared(db)
}

/**
 * A shared node's room as the index holds it (`shared_rooms`): the key the
 * room is named for, its relay's address and when it was opened. It is what
 * `.aleph/shared/<node>.json` holds in the folder, and the workspace's
 * document keeps it, so a person's other computers learn of the node from it
 * (docs/plans/shared-node.md, D9, D11).
 */
export interface SharedRoom {
  room: string
  relay: string
  openedAt: string
}

/** The room of the shared node `nodeId`, or null where the index holds none. */
export function sharedRoomOf(db: Database, nodeId: string): SharedRoom | null {
  const row = statement(db, 'SELECT room, relay, opened_at AS openedAt FROM shared_rooms WHERE node_id = ?').get(nodeId) as SharedRoom | undefined
  return row ?? null
}

/**
 * The room the index holds the shared node `nodeId` in, and its owner where its manifest names one: a computer that
 * learnt of the node from the workspace's document alone knows its room and not yet its owner. Null where the index
 * holds no room for it.
 */
export function sharedCopyOf(db: Database, nodeId: string): { room: string; owner: string | null } | null {
  const row = statement(db, 'SELECT r.room, n.owner FROM shared_rooms r LEFT JOIN shared_nodes n ON n.node_id = r.node_id WHERE r.node_id = ?').get(nodeId) as
    | { room: string; owner: string | null }
    | undefined
  return row ?? null
}

/** The room of the shared node `nodeId` written where the index holds none, or another. */
export function setSharedRoom(db: Database, nodeId: string, room: SharedRoom): void {
  statement(
    db,
    `INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES (@node, @room, @relay, @openedAt)
     ON CONFLICT(node_id) DO UPDATE SET room = excluded.room, relay = excluded.relay, opened_at = excluded.opened_at
     WHERE room IS NOT excluded.room OR relay IS NOT excluded.relay OR opened_at IS NOT excluded.opened_at`,
  ).run({ node: nodeId, ...room })
}

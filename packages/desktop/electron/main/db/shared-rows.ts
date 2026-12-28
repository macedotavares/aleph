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
import { statement } from './statements.js'
import { unitOf } from './transaction-units.js'

/** What a transaction read of `shared_blocks`. */
interface Kept {
  /** Whether the table holds a row; null until asked. */
  any: boolean | null
  /** Each block asked about, with its shared node; null for one that isn't shared. */
  nodes: Map<string, string | null>
  /** The nodes other people shared with this person; null until asked. */
  theirs: ReadonlySet<string> | null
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

/** What the transaction `db` is in read of `shared_blocks` is dropped: the caller wrote the table. */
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

/** The nodes other people shared with this person, read once a transaction. */
export function theirNodes(db: Database): ReadonlySet<string> {
  const held = keptOf(db)
  if (held !== null && held.theirs !== null) return held.theirs
  const theirs = new Set(statement(db, `SELECT node_id FROM shared_nodes WHERE state = 'theirs'`, { pluck: true }).all() as string[])
  if (held !== null) held.theirs = theirs
  return theirs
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

/** The room of the shared node `nodeId` written where the index holds none, or another. */
export function setSharedRoom(db: Database, nodeId: string, room: SharedRoom): void {
  statement(
    db,
    `INSERT INTO shared_rooms (node_id, room, relay, opened_at) VALUES (@node, @room, @relay, @openedAt)
     ON CONFLICT(node_id) DO UPDATE SET room = excluded.room, relay = excluded.relay, opened_at = excluded.opened_at
     WHERE room IS NOT excluded.room OR relay IS NOT excluded.relay OR opened_at IS NOT excluded.opened_at`,
  ).run({ node: nodeId, ...room })
}

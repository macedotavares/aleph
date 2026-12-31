// The shared nodes that stay out of what is published
// (docs/plans/network.md, rules 9 and 11; docs/plans/network-2-links.md, 2a
// step 2). A node shared with other people has an audience of its own, so it
// goes public only when that audience is everyone: when the person published
// the node itself, which its mark says. Nothing a node placed above it
// publishes takes it along. A node someone else shared is its owner's to
// publish, so it never goes, and its name never does either.
//
// Whose a block is comes from `shared_blocks`, which names each shared node's
// blocks, and from `shared_rooms`, which holds a node's room before an index
// built again has its rows. A workspace that shares nothing answers with one
// read. Writes nothing.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { markOf } from '../services/published-mark.js'

const SHARES = 'SELECT EXISTS (SELECT 1 FROM shared_blocks) OR EXISTS (SELECT 1 FROM shared_rooms)'

const NODE_OF = `SELECT coalesce((SELECT node_id FROM shared_rooms WHERE node_id = @id), (SELECT node_id FROM shared_blocks WHERE block_id = @id))`

/** The shared node block `id` belongs to, its own id for the node itself, or null for a block no shared node holds. */
function sharedNodeOf(db: Database, id: string): string | null {
  if (statement(db, SHARES, { pluck: true }).get() === 0) return null
  return statement(db, NODE_OF, { pluck: true }).get({ id }) as string | null
}

const isTheirs = (db: Database, node: string): boolean => statement(db, 'SELECT 1 FROM shared_rooms WHERE node_id = ? AND theirs = 1').get(node) !== undefined

/** Whether block `id` is part of a node someone else shared with this person. */
export function someoneElses(db: Database, id: string): boolean {
  const node = sharedNodeOf(db, id)
  return node !== null && isTheirs(db, node)
}

/**
 * Whether block `id` keeps an audience of its own beside block `from`: it
 * belongs to another shared node than `from` does, and the person hasn't
 * published that node. A row under `from` that is apart isn't sent with it,
 * and a link to one is no public link, whatever the instance still holds from
 * before the node was shared.
 */
export function apart(db: Database, from: string, id: string): boolean {
  const node = sharedNodeOf(db, id)
  if (node === null || node === sharedNodeOf(db, from)) return false
  return isTheirs(db, node) || (markOf(db, node)?.domain ?? null) === null
}

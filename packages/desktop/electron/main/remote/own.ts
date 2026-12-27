// Whether a reference names one of the reader's own nodes that is live in the
// workspace open now (docs/plans/n5-remote-nodes.md, D21), in which case a
// paste of it becomes an ordinary link to that node. The reader's key is read
// from the identity's folder, so reading needs no running identity service.

import type { Database } from 'better-sqlite3'
import type { PublicKeyHex } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { readLocal } from '../identity/context.js'

/** Answers the reader's block id for node `id` of `author`, or null. */
export type Own = (author: PublicKeyHex, id: string) => string | null

/** Whether block `id` is in the index and not in the Trash. */
function live(db: Database, id: string): boolean {
  return statement(db, 'SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(id) !== undefined
}

/**
 * The reader's own node for a reference: its id, when `author` is the key of
 * the person whose identity is in `identityDir` and the block is live in the
 * index `db()` answers. With no identity or no workspace open, none is.
 */
export function ownOf({ identityDir, db }: { identityDir: string; db: () => Database | null }): Own {
  return (author, id) => {
    const index = db()
    if (index === null) return null
    const local = readLocal(identityDir)
    return local.kind === 'identity' && local.state.person === author && live(index, id) ? id : null
  }
}

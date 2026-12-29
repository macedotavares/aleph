// The blocks a node's page holds, which its versions and its Restore go by.

import type { Database } from 'better-sqlite3'
import { ownFieldsBelowArm, rowsBelowArm } from '../services/node-places.js'

/**
 * Live blocks under `rootId`, itself included: through every row, and
 * through a field to a value that lives there (`node-places.ts`).
 */
export function subtreeIds(db: Database, rootId: string): Set<string> {
  const live = (id: string) => `${id} NOT IN (SELECT block_id FROM trash)`
  const rows = db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT ?
         UNION ${rowsBelowArm('sub', live('p.block_id'))}
         UNION ${ownFieldsBelowArm('sub', live('v.ref_block_id'))}
       )
       SELECT id FROM sub`,
    )
    .pluck()
    .all(rootId) as string[]
  return new Set(rows)
}

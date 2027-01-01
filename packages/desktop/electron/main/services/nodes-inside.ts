// The nodes that stand inside a shared node and live elsewhere (docs/plans/network.md, rule 9; backlog #2410): a clone
// of another node of the person's, a row a tag files in the Library, a node shared apart. Each keeps its own audience,
// so whoever isn't in it sees a grey "private node" row there, and the Share window tells the owner which ones.
//
// A node shared already has its rows named in `shared_blocks`. One the Share window is about to share has none there
// yet: its rows are the ones whose home is under it, by the rule the files are written by (`homeAmong`,
// `../org-sync/home-place.ts`), read for the whole node in one statement.

import type { Database } from 'better-sqlite3'
import { ANCHOR_BLOCK_IDS, FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, type BlockKind, type NodeInside } from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { isCalendarBlock } from './calendar-blocks.js'
import type { Ctx } from './context.js'
import { isSchemaBlock } from './schema-blocks.js'

interface Found {
  id: string
  content: string
  kind: BlockKind | null
  shared: string | null
}

/** The blocks placed under one of `own` that are none of them and are out of the Trash, those in the node's own list first. */
const apart = (own: string): string =>
  `SELECT b.id, b.content, b.kind, (SELECT s.node_id FROM shared_blocks s WHERE s.block_id = b.id) AS shared
     FROM placements p JOIN blocks b ON b.id = p.block_id
    WHERE p.parent_id IN (${own}) AND b.id NOT IN (${own}) AND b.id NOT IN (SELECT block_id FROM trash)
    GROUP BY b.id ORDER BY MIN(p.parent_id <> @node), MIN(p.position), MIN(p.rowid)`

const IN_SHARED = apart('SELECT block_id FROM shared_blocks WHERE node_id = @node')

/** Before the share: a row goes with the node where no place made earlier is its home, and the Library isn't. */
const IN_PRIVATE = `WITH RECURSIVE own(id) AS (
    SELECT @node
    UNION
    SELECT p.block_id FROM own JOIN placements p ON p.parent_id = own.id
     WHERE p.block_id NOT IN (SELECT block_id FROM shared_blocks) AND p.block_id NOT IN (SELECT block_id FROM trash)
       AND NOT EXISTS (
         SELECT 1 FROM placements q WHERE q.block_id = p.block_id AND q.parent_id IS NOT NULL AND q.rowid <> p.rowid
            AND (q.parent_id = @library
              OR (q.rowid < p.rowid AND q.parent_id <> @favorites AND q.parent_id NOT IN (SELECT block_id FROM trash))))
  ) ${apart('SELECT id FROM own')}`

/** Whether the person can share the node on its own: a tag and a property can't be, nor can one of Aleph's own nodes. */
const canBeShared = (db: Database, id: string): boolean => !ANCHOR_BLOCK_IDS.has(id) && !isSchemaBlock(db, id)

/**
 * The nodes placed inside `nodeId` that don't go with it when it is shared, each once. A year, a month and a day are
 * left out: every workspace names them alike. None for a row of a shared node, which isn't shared on its own.
 */
export function nodesInside({ db }: Ctx, nodeId: string): NodeInside[] {
  const node = sharedNodeOf(db, nodeId)
  if (node !== null && node !== nodeId) return []
  const found = (
    node === null
      ? statement(db, IN_PRIVATE).all({ node: nodeId, library: LIBRARY_BLOCK_ID, favorites: FAVORITES_BLOCK_ID })
      : statement(db, IN_SHARED).all({ node: nodeId })
  ) as Found[]
  return found
    .filter(({ id }) => !isCalendarBlock(db, id))
    .map(({ id, content, kind, shared }) => ({ id, content, kind, sharedNode: shared, shareable: canBeShared(db, id) }))
}

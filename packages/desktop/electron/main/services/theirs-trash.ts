// The rows in the Trash that went there from a node someone else shared (backlog #2287,
// docs/plans/trashed-shared-row.md). Such a row is no shared block any more, so nothing but its places says whose it
// was: its first place leads up, through rows in the Trash, to a live row of the node. Places are what the trash file
// and a rebuild keep, so the answer outlives both.
//
// The rule is the one a restore (`cameFrom`) and an ending (`trashedUnder`) read, both in `./taken-out.ts`; here it is
// asked of every row in the Trash at once. The trash file leaves such rows out while the person doesn't place the node
// (`../org-sync/trash-render.ts`), and the workspace's document keeps none of them (`../document/reader.ts`).

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { unplacedAmong } from './shared-placed.js'

/** Each block in the Trash that went there from one of `nodes`, the nodes someone else shared, with that node. Empty, and no statement, where there are none. */
export function theirsTrash(db: Database, nodes: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  if (nodes.length === 0) return out
  const roots = statement(
    db,
    `WITH RECURSIVE up(root, at) AS (
       SELECT block_id, block_id FROM trash WHERE root_id IS NULL
       UNION SELECT up.root, p.parent_id FROM up CROSS JOIN trash t ON t.block_id = up.at CROSS JOIN placements p
          ON p.id = (SELECT q.id FROM placements q WHERE q.block_id = up.at ORDER BY q.created_at, q.rowid LIMIT 1)
        WHERE p.parent_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM placements f WHERE f.block_id = up.at AND f.parent_id = @library))
     SELECT up.root, s.node_id FROM up CROSS JOIN shared_blocks s ON s.block_id = up.at
      WHERE s.node_id IN (SELECT value FROM json_each(@nodes)) AND NOT EXISTS (SELECT 1 FROM trash t WHERE t.block_id = up.at)`,
  )
    .raw()
    .all({ library: LIBRARY_BLOCK_ID, nodes: JSON.stringify(nodes) }) as Array<[root: string, node: string]>
  if (roots.length === 0) return out
  for (const [root, node] of roots) out.set(root, node)
  const held = statement(db, 'SELECT block_id, root_id FROM trash WHERE root_id IN (SELECT value FROM json_each(?))').raw()
  for (const [block, root] of held.all(JSON.stringify([...out.keys()])) as Array<[block: string, root: string]>) {
    const node = out.get(root)
    if (node !== undefined) out.set(block, node)
  }
  return out
}

/** What the files leave out of the Trash, and why. */
export interface KeptApart {
  /** The blocks of `theirsTrash` whose node the person's outline holds nowhere. */
  apart: Set<string>
  /** Each node that has an entry in the Trash, with whether it is unplaced. */
  nodes: Map<string, boolean>
}

/** Of the rows in the Trash that went there from `nodes`, those the files leave out now. */
export function keptApart(db: Database, nodes: readonly string[]): KeptApart {
  const from = theirsTrash(db, nodes)
  const named = [...new Set(from.values())]
  const unplaced = unplacedAmong(db, named)
  return {
    apart: new Set([...from].filter(([, node]) => unplaced.has(node)).map(([block]) => block)),
    nodes: new Map(named.map((node) => [node, unplaced.has(node)])),
  }
}

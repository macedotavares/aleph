// A row whose whole text is one link, made a place of the node it links to
// where a load would make it one (backlog #1914). The load's own pass
// decides (`convertSoleLinkWrappers`, ../org-sync/clone-repairs.ts, the
// user's decision of 2026-10-06): it runs on the row alone and is rolled
// back, so the rule that turns such a row lives in one place. The blur's
// write then makes the place (`convertToClone`, ./clones.ts), which holds
// the row for its undo. A connection's write of such a row (a node added,
// a text edited, the redo of either) lands as the window's blur makes it,
// and the index stays the one a rebuild of its files makes.

import type { Database } from 'better-sqlite3'
import { convertSoleLinkWrappers } from '../org-sync/clone-repairs.js'
import { statement } from '../db/statements.js'
import { AppError, type Ctx } from './context.js'
import { convertToClone } from './clones.js'
import { soleLinkTarget } from './canonical.js'

/** Where a row of one link went: the node placed where it stood, under its parent. */
interface LinkRowPlaced {
  node: string
  parent: string
}

/**
 * The place of the row the load's pass makes a place of another node, and
 * that node, or null where the pass leaves the row a row holding its link:
 * the pass runs on the row alone, is read, and is rolled back.
 */
function turnedByLoad(db: Database, rowId: string): { placement: string; parent: string; node: string } | null {
  const places = statement(db, 'SELECT id, parent_id AS parent FROM placements WHERE block_id = ?').all(rowId) as Array<{ id: string; parent: string | null }>
  const now = statement(db, 'SELECT block_id FROM placements WHERE id = ?', { pluck: true })
  db.exec('SAVEPOINT link_row_turned')
  try {
    convertSoleLinkWrappers(db, [rowId])
    for (const { id, parent } of places) {
      const node = now.get(id) as string | undefined
      if (node !== undefined && node !== rowId && parent !== null) return { placement: id, parent, node }
    }
    return null
  } finally {
    db.exec('ROLLBACK TO link_row_turned')
    db.exec('RELEASE link_row_turned')
  }
}

/**
 * The row, when its whole text is one link and a load would make it a
 * place of the node it links to, made one as its blur makes it: where it
 * went, or null where it stays a row holding the link.
 */
export function placeLinkRow(ctx: Ctx, rowId: string): LinkRowPlaced | null {
  const content = statement(ctx.db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(rowId) as string | undefined
  // The pass reads only a row whose text is one link, as it does at a load.
  if (soleLinkTarget(content?.trim()) === null) return null
  const turned = turnedByLoad(ctx.db, rowId)
  if (turned === null) return null
  try {
    convertToClone(ctx, turned.placement, turned.node)
  } catch (e) {
    // why: the blur refuses a row the load turns on none of its own guards; a refusal leaves the row as it is.
    if (e instanceof AppError) return null
    throw e
  }
  return { node: turned.node, parent: turned.parent }
}

/** What a connection's write tells its app of a row `placeLinkRow` placed, or left. */
export function placedLine(rowId: string, placed: LinkRowPlaced | null): string {
  return placed === null ? `${rowId} stays a node holding its link` : `placed ${placed.node} under ${placed.parent} where ${rowId} was, and ${rowId} is gone`
}

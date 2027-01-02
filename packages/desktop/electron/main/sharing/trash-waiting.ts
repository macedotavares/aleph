// The Trash's entries from a node someone else shared, put back once its rows are in the index again (backlog #2287,
// docs/plans/trashed-shared-row.md). No file holds such an entry while the person places the node nowhere, so a rebuild
// carries it in `shared_trash_waiting` (`../services/theirs-trash.ts`) until the row it stood under is there to hold it.

import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { placeholders, quoteIdent } from '../db/sql.js'
import { statement } from '../db/statements.js'
import type { Ctx } from '../services/context.js'
import { deleteTaken, insertTaken, type Row } from '../services/taken-rows.js'
import type { WaitingRows } from '../services/theirs-trash.js'
import { settleTrashHeld } from '../services/trash-held.js'
import { holdsBlock, isSharedNode, isStub } from './rows.js'

/** The nodes with entries waiting whose rows the index holds. */
export function trashBackOwed(db: Database): string[] {
  const nodes = statement(db, 'SELECT DISTINCT node_id FROM shared_trash_waiting', { pluck: true }).all() as string[]
  return nodes.filter((node) => isSharedNode(db, node) && !isStub(db, node))
}

/** Whether `id` is what a load made of a link to it: a stub filed in the Library alone, which gives way to the row. */
function gaveWay(db: Database, id: string): boolean {
  if (!isStub(db, id) || isSharedNode(db, id)) return false
  return statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id IS NOT ?').get(id, LIBRARY_BLOCK_ID) === undefined
}

/**
 * The entry `held` put back in the Trash under the row it stood under. `later` when that row isn't there yet, which
 * another entry may bring; `gone` when the index holds one of its blocks otherwise: the node lists it again.
 */
function putBack(db: Database, { taken, trash }: WaitingRows): 'back' | 'later' | 'gone' {
  const blocks = trash.map((row) => String(row['block_id']))
  const there = blocks.filter((id) => holdsBlock(db, id))
  if (there.some((id) => !gaveWay(db, id))) return 'gone'
  const inEntry = new Set(blocks)
  const placed = (row: Row): boolean => typeof row['parent_id'] === 'string' && (inEntry.has(row['parent_id']) || holdsBlock(db, row['parent_id']))
  const tables = taken.tables.map(([table, rows]): [string, Row[]] => [table, table === 'placements' ? rows.filter(placed) : rows])
  if (!tables.some(([table, rows]) => table === 'placements' && rows.some((row) => row['block_id'] === taken.root))) return 'later'
  deleteTaken(db, there)
  // In the Trash before the rows are made, so none of them reads as a row of the node (`settleSharedAt`).
  for (const row of trash) {
    const columns = Object.keys(row)
    statement(db, `INSERT OR IGNORE INTO trash (${columns.map(quoteIdent).join(', ')}) VALUES (${placeholders(columns.length)})`).run(...Object.values(row))
  }
  insertTaken(db, { root: taken.root, tables })
  return 'back'
}

/**
 * The entries of `node` that wait put back, in the caller's transaction, with the shared nodes' guard lifted. One whose
 * place is gone from the node is let go: every other member holds the row in their Trash still.
 */
export function putTrashBack(ctx: Ctx, node: string): void {
  const { db } = ctx
  let waiting = (statement(db, 'SELECT entry FROM shared_trash_waiting WHERE node_id = ? ORDER BY root_id', { pluck: true }).all(node) as string[]).map(
    (entry) => JSON.parse(entry) as WaitingRows,
  )
  if (waiting.length === 0) return
  // A row may have stood under another that went to the Trash on its own, so each pass may make room for the next.
  for (let left = Infinity; waiting.length < left; ) {
    left = waiting.length
    waiting = waiting.filter((held) => putBack(db, held) === 'later')
  }
  statement(db, 'DELETE FROM shared_trash_waiting WHERE node_id = ?').run(node)
  settleTrashHeld(db)
  ctx.requestOrgSync()
}

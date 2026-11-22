// Each list's rows, kept as writes change them (EA15b part 5b,
// docs/plans/ea15-the-budgets.md, E34; migration v43): how many rows a node
// has under it, how many are tasks, how many done. A list past 500 rows is
// read by window, and its length and each row's count of its own list were
// counts of the whole list at every read: 273 ms for the Library at 500,000
// blocks. `list_rows` holds them, moved by triggers at each write, so a
// read is one row at any length; a load rests the triggers and counts every
// list once as it ends (`fillListRows`). `list-rows.test.ts` holds the
// table to a count after each write of the writer's walk.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'

/** A list's rows as its page lists them, its tasks among them, and those done. */
export interface ListRows {
  rows: number
  tasks: number
  done: number
}

/**
 * Each list's counts, as a page lists it: the rows in the Trash left out,
 * and under a trashed node counted, since its rows are its own there. A
 * node with no row under it is absent.
 */
export function listRows(db: Database, parentIds: readonly string[]): Map<string, ListRows> {
  const out = new Map<string, ListRows>()
  if (parentIds.length === 0) return out
  const read =
    parentIds.length === 1
      ? (statement(
          db,
          `SELECT parent_id, rows, tasks, done, held, held_tasks, held_done, EXISTS (SELECT 1 FROM trash WHERE block_id = parent_id)
             FROM list_rows WHERE parent_id = ?`,
          { raw: true },
        ).all(parentIds[0]) as Row[])
      : (statement(
          db,
          `SELECT parent_id, rows, tasks, done, held, held_tasks, held_done, EXISTS (SELECT 1 FROM trash WHERE block_id = parent_id)
             FROM list_rows WHERE parent_id IN (SELECT value FROM json_each(?))`,
          { raw: true },
        ).all(JSON.stringify([...new Set(parentIds)])) as Row[])
  for (const [id, rows, tasks, done, held, heldTasks, heldDone, trashed] of read) {
    out.set(id, trashed === 1 ? { rows: rows + held, tasks: tasks + heldTasks, done: done + heldDone } : { rows, tasks, done })
  }
  return out
}

type Row = [string, number, number, number, number, number, number, number]

/**
 * Every list's counts, from the tables as they stand: a row a list, its rows
 * out of the Trash and in it, the tasks and the done among each. A placement
 * whose block has no row counts as a row with no task state.
 */
const FILL = `
  INSERT INTO list_rows (parent_id, rows, tasks, done, held, held_tasks, held_done)
    SELECT p.parent_id,
           SUM(t.block_id IS NULL),
           SUM(t.block_id IS NULL AND b.task_state IS NOT NULL),
           SUM(t.block_id IS NULL AND b.task_state IS 'done'),
           SUM(t.block_id IS NOT NULL),
           SUM(t.block_id IS NOT NULL AND b.task_state IS NOT NULL),
           SUM(t.block_id IS NOT NULL AND b.task_state IS 'done')
      FROM placements p
      LEFT JOIN blocks b ON b.id = p.block_id
      LEFT JOIN trash t ON t.block_id = p.block_id
     WHERE p.parent_id IS NOT NULL
     GROUP BY p.parent_id`

/** Every list counted again from the tables: after a load. */
export function fillListRows(db: Database): void {
  statement(db, 'DELETE FROM list_rows').run()
  statement(db, FILL).run()
}

/** The counts' triggers taken off for a load; the function puts them back and counts every list. */
export function restListRowsTriggers(db: Database): () => void {
  const triggers = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'list_rows_*'")
    .all() as Array<{ name: string; sql: string }>
  for (const t of triggers) db.exec(`DROP TRIGGER ${t.name}`)
  return () => {
    fillListRows(db)
    for (const t of triggers) db.exec(t.sql)
  }
}

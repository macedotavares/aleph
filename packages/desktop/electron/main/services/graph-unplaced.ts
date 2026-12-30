// The nodes the kept graph leaves out, followed by each settle
// (docs/plans/network-1-people.md, 1b.3, decisions 4 to 6).
//
// A node someone else shared that the person hasn't placed is left out of the
// Graph with every block of it (`hidden`, `./graph-rule.ts`). Whether a node is
// placed is transitive: a place made or taken away under a row of the
// person's, or that row sent to the Trash, can place or unplace a node no
// write logged. So the settle compares the unplaced nodes it finds now with
// the ones the last settle left out, which `graph_unplaced` keeps (migration
// v78), and reads every block of each node that came in or went out. It asks
// only when its log holds a block. The nodes someone else shared and the ones
// left out before are read in the settle's one read of its log, so a
// workspace that holds no such node runs no statement more.

import type { Database } from 'better-sqlite3'
import { sharedAmong } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { unplacedAmong } from './shared-placed.js'

const NONE: ReadonlySet<string> = new Set()

/** What a settle read of its log: the writes logged, the nodes someone else shared, and those the last settle left out. */
export interface GraphLog {
  logged: Array<[kind: string, id: string]>
  theirs: string[]
  before: Set<string>
}

/** The log, the nodes someone else shared and the nodes the last settle left out, in one statement. */
export function readLog(db: Database): GraphLog {
  const rows = statement(
    db,
    `SELECT kind, id FROM graph_pending
     UNION ALL SELECT 'theirs', node_id FROM shared_rooms WHERE theirs = 1
     UNION ALL SELECT 'unplaced', id FROM graph_unplaced`,
    { raw: true },
  ).all() as Array<[string, string]>
  const out: GraphLog = { logged: [], theirs: [], before: new Set() }
  for (const row of rows) {
    if (row[0] === 'theirs') out.theirs.push(row[1])
    else if (row[0] === 'unplaced') out.before.add(row[1])
    else out.logged.push(row)
  }
  return out
}

/**
 * The nodes this settle leaves out. Every block of each node that came in or went out since the last settle joins
 * `blocks`, to be read again, and `graph_unplaced` is written to match. A log of labels or places alone keeps the
 * answer the last settle had, and a workspace with no node someone else shared reads nothing.
 */
export function settleUnplaced(db: Database, theirs: readonly string[], before: ReadonlySet<string>, blocks: Set<string>): ReadonlySet<string> {
  if (theirs.length === 0 && before.size === 0) return NONE
  const now = blocks.size === 0 ? before : unplacedAmong(db, theirs)
  const came = [...now].filter((id) => !before.has(id))
  const went = [...before].filter((id) => !now.has(id))
  const moved = [...came, ...went]
  if (moved.length > 0) {
    for (const id of moved) blocks.add(id)
    const rows = statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id IN (SELECT value FROM json_each(?))', { pluck: true }).all(
      JSON.stringify(moved),
    ) as string[]
    for (const id of rows) blocks.add(id)
    for (const id of came) statement(db, 'INSERT OR IGNORE INTO graph_unplaced (id) VALUES (?)').run(id)
    for (const id of went) statement(db, 'DELETE FROM graph_unplaced WHERE id = ?').run(id)
  }
  // Whose node each block is, read for every block at once, so `hidden` asks no statement a block.
  if (now.size > 0) sharedAmong(db, [...blocks])
  return now
}

/** The nodes a whole build left out, kept for the next settle to compare with. */
export function keepUnplaced(db: Database, unplaced: ReadonlySet<string>): void {
  const add = statement(db, 'INSERT OR IGNORE INTO graph_unplaced (id) VALUES (?)')
  for (const id of unplaced) add.run(id)
}

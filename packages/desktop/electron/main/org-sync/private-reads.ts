// The writer's lists with the private places among their rows (docs/plans/private-rows.md): a place a shared node's list
// keeps for a node this person lacks is written as a link line where it stands.
//
// Each read is the writer's own statement over `placements`. Where the index holds a private place under a shared row, a
// second arm reads those too, each table by its own index, and a row goes before a private place at the same position.
// A workspace that holds none runs the first arm alone. A private place under a row that is no row of a shared node now,
// or of a node in the Trash, is in no list.

import type { Database, Statement } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { anyPrivate } from '../services/private-places.js'

/** The home the writer gives a private place's node when the index holds no place of it: it is no list's parent, so the node is a link line everywhere. */
export const PRIVATE_HOME = 'private'

const SHOWN = 'q.parent_id IN (SELECT block_id FROM shared_blocks) AND q.block_id NOT IN (SELECT block_id FROM trash)'
const LIVE = 'AND block_id NOT IN (SELECT block_id FROM trash)'
/** Where a private place ranks among the places at one position: after every row, whose rowid this stands for. */
const AFTER_ROWS = '9007199254740991'

/** The nodes the index holds a shown private place for. Where the table is empty, as in a workspace that shares nothing, a save asks that alone. */
export function privateNodes(db: Database): ReadonlySet<string> {
  if (!anyPrivate(db)) return new Set()
  return new Set(statement(db, `SELECT DISTINCT q.block_id FROM private_places q WHERE ${SHOWN}`, { pluck: true }).all() as string[])
}

/** The lists a read takes, as SQL after `parent_id`: every one, the one `@parents` names, a JSON list's, or a scoped save's (`serialize-data.ts`). */
type Picked = 'IS NOT NULL' | '= @parents' | 'IN (SELECT value FROM json_each(@parents))' | 'IN (SELECT id FROM temp.org_scope_parents)'

/**
 * The child lists of the parents `picked` names, each in order, a row as its block (`child`) and
 * its parent: the live ones, or the trashed too, with the private places among them when `privates` says so.
 */
export function childLists(db: Database, picked: Picked, privates: boolean, trashedToo = false): Statement {
  const own = `SELECT block_id AS child, parent_id AS parent, position, rowid AS at FROM placements WHERE parent_id ${picked} ${trashedToo ? '' : LIVE}`
  const beside = `UNION ALL SELECT q.block_id, q.parent_id, q.position, ${AFTER_ROWS} FROM private_places q WHERE q.parent_id ${picked} AND ${SHOWN}`
  return statement(db, `${own} ${privates ? beside : ''} ORDER BY parent, position, at`)
}

/** The rows `lists` reads, those the files write (`written`), each parent's in order. */
export function listsByParent(lists: Statement, written: (row: { parent_id: string; block_id: string }) => boolean): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const { parent, child } of lists.all() as Array<{ parent: string; child: string }>) {
    if (!written({ parent_id: parent, block_id: child })) continue
    const list = out.get(parent)
    if (list) list.push(child)
    else out.set(parent, [child])
  }
  return out
}

/** The live places of the blocks a JSON list names, by parent, in order. */
export function namedPlaces(db: Database, privates: boolean): Statement {
  const own =
    'SELECT p.parent_id AS parent, p.block_id AS id, p.position AS position, p.rowid AS row FROM json_each(@ids) j CROSS JOIN placements p ON p.block_id = j.value ' +
    'WHERE p.parent_id IS NOT NULL AND p.block_id NOT IN (SELECT block_id FROM trash)'
  const beside = `UNION ALL SELECT q.parent_id, q.block_id, q.position, ${AFTER_ROWS} FROM json_each(@ids) j CROSS JOIN private_places q ON q.block_id = j.value WHERE ${SHOWN}`
  return statement(db, `${own} ${privates ? beside : ''} ORDER BY parent, position, row`)
}

/** The live place the index orders right before the place `position`, `row` under `parent`. */
export function placeBefore(db: Database, privates: boolean): Statement {
  const before = 'parent_id = @parent AND position <= @position'
  const own = `SELECT block_id, position, rowid AS row FROM placements WHERE ${before} AND (position < @position OR rowid < @row) ${LIVE} ORDER BY position DESC, rowid DESC LIMIT 1`
  const beside = `SELECT block_id, position, ${AFTER_ROWS} AS row FROM private_places q WHERE ${before} AND (position < @position OR ${AFTER_ROWS} < @row) AND ${SHOWN} ORDER BY position DESC LIMIT 1`
  return statement(db, privates ? `SELECT * FROM (SELECT * FROM (${own}) UNION ALL SELECT * FROM (${beside})) ORDER BY position DESC, row DESC LIMIT 1` : own, {
    pluck: true,
  })
}

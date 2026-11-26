// Where a node stands (docs/plans/values-as-places.md). A node's places are
// its rows, in `placements`, and the fields that hold it, in
// `block_property_values`. The SQL that asks where a node is, what holds it
// and what is under a node is written here once, as text a caller builds its
// statement from, as `clone-rule.ts` and `kept-counts.ts` do.
//
// A node with no row of its own lives in its field: its holders are its
// parents, and a walk passes through that field to it. A node with a row is,
// in a field, one more place: it counts, and no walk passes through it.
// Liveness alone passes through every field (`everyFieldBelowArm`): a node
// whose only row is in the Trash lives on while a live node's field holds it.
//
// No SQL view joins the two tables: SQLite reads one whole whenever it is
// joined, counted per row or walked, 3.6 s for a page's counts at a million
// blocks (the plan's section 0).
//
// In the arms, `cte` is the walk's table, whose column is `id`, and `extra`
// is a further condition. `id` is a SQL expression.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'

const and = (extra: string): string => (extra === '' ? '' : ` AND ${extra}`)
const where = (extra: string): string => (extra === '' ? '' : ` WHERE ${extra}`)

/** How many fields hold the node `id`, a value a place. */
export const fieldCountSql = (id: string): string =>
  `(SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ${id})`

/** Whether a field holds the node `id`. */
export const inFieldSql = (id: string): string =>
  `EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = ${id})`

/** Whether the node `id` has a row of its own. */
export const hasRowSql = (id: string): string =>
  `EXISTS (SELECT 1 FROM placements WHERE block_id = ${id})`

/** The nodes whose fields hold the node bound, each once. */
export const FIELD_HOLDERS_SQL =
  'SELECT DISTINCT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ?'

/** Up: a row's parents. */
export const rowsAboveArm = (cte: string, extra = ''): string =>
  `SELECT p.parent_id FROM ${cte} CROSS JOIN placements p ON p.block_id = ${cte}.id WHERE p.parent_id IS NOT NULL${and(extra)}`

/**
 * Up: the holders of a node with no row of its own. The test is on the node
 * being climbed, before the join: on each value row it cost 16 ms at a
 * million blocks from a node 106,470 holders name, and here 0.3 ms.
 */
export const fieldAboveArm = (cte: string, extra = ''): string =>
  `SELECT bp.block_id FROM ${cte} CROSS JOIN block_property_values v ON v.ref_block_id = ${cte}.id ` +
  `CROSS JOIN block_properties bp ON bp.id = v.property_id ` +
  `WHERE NOT EXISTS (SELECT 1 FROM placements o WHERE o.block_id = ${cte}.id)${and(extra)}`

/** Down: a node's rows. */
export const rowsBelowArm = (cte: string, extra = ''): string =>
  `SELECT p.block_id FROM placements p JOIN ${cte} ON p.parent_id = ${cte}.id${where(extra)}`

/** Down: every value of a node's fields (liveness). */
export const everyFieldBelowArm = (cte: string, extra = ''): string =>
  `SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ` +
  `JOIN ${cte} ON bp.block_id = ${cte}.id WHERE v.ref_block_id IS NOT NULL${and(extra)}`

/** Down: the values that live in a node's fields, each a node with no row of its own. */
export const ownFieldsBelowArm = (cte: string, extra = ''): string =>
  everyFieldBelowArm(cte, `NOT EXISTS (SELECT 1 FROM placements o WHERE o.block_id = v.ref_block_id)${and(extra)}`)

/** How many fields hold `id`. */
export function fieldCount(db: Database, id: string): number {
  return statement(db, `SELECT ${fieldCountSql('?')}`, { pluck: true }).get(id) as number
}

/** Whether a field holds `id`. */
export function inField(db: Database, id: string): boolean {
  return (statement(db, `SELECT ${inFieldSql('?')}`, { pluck: true }).get(id) as number) !== 0
}

/** The nodes whose fields hold `id`, each once. */
export function fieldHolders(db: Database, id: string): string[] {
  return statement(db, FIELD_HOLDERS_SQL, { pluck: true }).all(id) as string[]
}

/**
 * The holder a value's path runs through: the one whose value was made
 * first, among those out of the Trash. Asked only of a node that has no row
 * parent.
 */
export function firstLiveFieldHolder(db: Database, id: string): string | null {
  const holder = statement(
    db,
    `SELECT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
      WHERE v.ref_block_id = ? AND bp.block_id NOT IN (SELECT block_id FROM trash)
      ORDER BY v.created_at, v.rowid LIMIT 1`,
    { pluck: true },
  ).get(id) as string | undefined
  return holder ?? null
}

/**
 * `root` and what is under it, each once: its rows, the values that live in
 * its fields, and the same under each.
 */
export function ownBelow(db: Database, root: string): string[] {
  return statement(
    db,
    `WITH RECURSIVE sub(id) AS (
       SELECT ?
       UNION ${rowsBelowArm('sub')}
       UNION ${ownFieldsBelowArm('sub')}
     ) SELECT id FROM sub`,
    { pluck: true },
  ).all(root) as string[]
}

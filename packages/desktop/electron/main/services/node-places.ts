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
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/shared'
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

/** Up one step from the node bound: its rows' parents, and the holders of a node with no row of its own. */
const UP_SQL = `WITH here(id) AS (SELECT ?) ${rowsAboveArm('here')} UNION ${fieldAboveArm('here')}`

/** `UP_SQL` as the files are written: through no pin, which is a link line, and through no block in the Trash. */
const WRITTEN_UP_SQL =
  `WITH here(id) AS (SELECT ?) ${rowsAboveArm('here', `p.parent_id != '${FAVORITES_BLOCK_ID}' AND p.parent_id NOT IN (SELECT block_id FROM trash)`)} ` +
  `UNION ${fieldAboveArm('here', 'bp.block_id NOT IN (SELECT block_id FROM trash)')}`

/** The blocks a walk up from `from` meets by `sql`, each once and `from` first, climbing past none that `stop` names. */
function* climb(db: Database, sql: string, from: string, stop: (id: string) => boolean): Generator<string> {
  const up = statement(db, sql, { pluck: true })
  const seen = new Set<string>()
  const frontier = [from]
  for (let current = frontier.pop(); current !== undefined; current = frontier.pop()) {
    if (seen.has(current)) continue
    seen.add(current)
    yield current
    if (!stop(current)) for (const next of up.all(current) as string[]) frontier.push(next)
  }
}

/**
 * Whether `id` is `top` or stands below it: a walk up through every row,
 * since a clone has more than one way to Root and any of them can lead to
 * `top`, and from a node with no row of its own through the fields that
 * hold it, as every walk up passes (backlog #1981).
 */
export function standsBelow(db: Database, id: string, top: string): boolean {
  for (const met of climb(db, UP_SQL, id, () => false)) if (met === top) return true
  return false
}

/**
 * Whether `id` stands below `top` alone: every way the files write from it
 * up to Root passes through `top`. A place under such a block holds `top`
 * in a ring no file writes, and the next open drops it with its rows
 * (backlog #1981). False for a block not below `top` at all.
 */
export function belowAlone(db: Database, id: string, top: string): boolean {
  let met = false
  for (const at of climb(db, WRITTEN_UP_SQL, id, (block) => block === top)) {
    if (at === ROOT_BLOCK_ID) return false
    if (at === top) met = true
  }
  return met
}

/**
 * The order that makes a placement canonical: the Library first, then the
 * oldest, then the first inserted. One fragment, so `canonicalParents`
 * can't drift from `pickCanonicalPlacement`, nor the trash file's places
 * from either (`trash-render.ts`), nor a References row's place from them
 * (`holders.ts`).
 */
// A pin is a bookmark, never a home (as for Library filing): a node shown in
// Favorites takes its path from where it lives. A loaded workspace stamps
// every placement with one time, so without this the file's order decided,
// and a pinned day read "25" in the sidebar, its path running through
// Favorites in place of its month.
export const CANONICAL_ORDER = `(parent_id = '${LIBRARY_BLOCK_ID}') DESC, (parent_id = '${FAVORITES_BLOCK_ID}') ASC, created_at ASC, rowid ASC`

/**
 * The value blocks that mention a block (O5): unplaced blocks a property value
 * points at, whose content holds a pill of the target. "Directed by @Wong
 * Kar-wai" on a film is one, and it mentions Chen Ka-wing on the film's
 * behalf. A placed block's mentions are counted through its placements, so it
 * is left out here. Binds two `?`: the target, twice.
 */
export const VALUE_BLOCKS_MENTIONING_SQL =
  'SELECT w.source_id FROM block_links w ' +
  "WHERE w.target = ? AND w.kind = 'id' AND w.source_kind = 'block' AND w.source_id != ? " +
  'AND w.source_id NOT IN (SELECT block_id FROM trash) ' +
  'AND NOT EXISTS (SELECT 1 FROM placements pw WHERE pw.block_id = w.source_id)'

/**
 * A value that is read: its field is not set by a variable or a formula, whose
 * stored values from before stay in the file, unread (docs/engine.md, Set by).
 * `bp` is the value's field row.
 */
export const READ_FIELD = 'NOT EXISTS (SELECT 1 FROM property_definitions sd WHERE sd.id = bp.property_id AND sd.set_by IS NOT NULL)'

/** A holder References lists: out of the Trash, with a row somewhere. `b` is the holder's block. */
const LISTED_HOLDER = 'b.id NOT IN (SELECT block_id FROM trash) AND EXISTS (SELECT 1 FROM placements WHERE block_id = b.id)'

/**
 * The values naming the node bound, each with its field's name and
 * definition, its holder and the holder's last edit: the light read of a
 * node's holders that References sorts and windows (EA15b part 9). The
 * holder is listed (`LISTED_HOLDER`). Binds the node.
 */
export const HOLDER_VALUES_SQL = `
  SELECT bp.key, bp.property_id, b.id, v.id, b.updated_at
    FROM block_property_values v
    CROSS JOIN block_properties bp ON bp.id = v.property_id
    CROSS JOIN blocks b ON b.id = bp.block_id
   WHERE v.ref_block_id = ? AND ${READ_FIELD} AND ${LISTED_HOLDER}`

/**
 * The values that hold the node bound without naming it, in the same five
 * columns: a value block mentioning it beside other words, and on a day's
 * page, given `day` (the Date values covering it, as SQL binding the date
 * three times), the Date values whose span covers it. Binds the node twice,
 * then the date three times when `day` is given.
 */
export function holderOtherValuesSql(day: string | null): string {
  return `
  SELECT bp.key, bp.property_id, b.id, v.id, b.updated_at
    FROM (SELECT id FROM block_property_values WHERE ref_block_id IN (${VALUE_BLOCKS_MENTIONING_SQL})${day === null ? '' : ` UNION ${day}`}) held
    CROSS JOIN block_property_values v ON v.id = held.id
    CROSS JOIN block_properties bp ON bp.id = v.property_id
    CROSS JOIN blocks b ON b.id = bp.block_id
   WHERE ${READ_FIELD} AND ${LISTED_HOLDER}`
}

/**
 * The values of the holders bound as a JSON array that hold the node, by
 * any of the three ways above, in the same five columns and a sixth, whether
 * the value names the node itself: what a kept list of a node's holders
 * reads again for the holders a write touched, starting from each holder.
 * Binds the node, the holders, the node three times, then the day's date
 * three times when `day` is given.
 */
export function holderValuesAmongSql(day: string | null): string {
  return `
  SELECT bp.key, bp.property_id, b.id, v.id, b.updated_at, v.ref_block_id = ?
    FROM json_each(?) j
    CROSS JOIN blocks b ON b.id = j.value
    CROSS JOIN block_properties bp ON bp.block_id = b.id
    CROSS JOIN block_property_values v ON v.property_id = bp.id
   WHERE (v.ref_block_id = ? OR v.ref_block_id IN (${VALUE_BLOCKS_MENTIONING_SQL})${day === null ? '' : ` OR v.id IN (${day})`})
     AND ${READ_FIELD} AND ${LISTED_HOLDER}`
}

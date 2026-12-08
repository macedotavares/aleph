// Each list's kept counts against a count of the tables (EA15b part 5b,
// `electron/main/services/list-rows.ts`): what a walk holds after its writes.

import type { Database } from 'better-sqlite3'

/** Every list's rows, tasks and done, live and in the Trash, counted from the tables. */
export function listRowsCounted(db: Database): string[] {
  return (
    db
      .prepare(
        `SELECT p.parent_id AS id,
                SUM(t.block_id IS NULL) AS a, SUM(t.block_id IS NULL AND b.task_state IS NOT NULL) AS b, SUM(t.block_id IS NULL AND b.task_state IS 'done') AS c,
                SUM(t.block_id IS NOT NULL) AS d, SUM(t.block_id IS NOT NULL AND b.task_state IS NOT NULL) AS e, SUM(t.block_id IS NOT NULL AND b.task_state IS 'done') AS f
           FROM placements p LEFT JOIN blocks b ON b.id = p.block_id LEFT JOIN trash t ON t.block_id = p.block_id
          WHERE p.parent_id IS NOT NULL GROUP BY p.parent_id`,
      )
      .all() as Array<Record<string, string | number>>
  )
    .map((r) => `${String(r['id'])} ${String(r['a'])} ${String(r['b'])} ${String(r['c'])} ${String(r['d'])} ${String(r['e'])} ${String(r['f'])}`)
    .sort()
}

export function listRowsKept(db: Database): string[] {
  return (db.prepare('SELECT parent_id, rows, tasks, done, held, held_tasks, held_done FROM list_rows').all() as Array<Record<string, string | number>>)
    .map(
      (r) =>
        `${String(r['parent_id'])} ${String(r['rows'])} ${String(r['tasks'])} ${String(r['done'])} ${String(r['held'])} ${String(r['held_tasks'])} ${String(r['held_done'])}`,
    )
    .sort()
}

/** What differs between the kept counts and the count, spelled out; empty when they agree. */
export function listRowsApart(db: Database, label = ''): string {
  const kept = listRowsKept(db)
  const counted = listRowsCounted(db)
  const inCounted = new Set(counted)
  const inKept = new Set(kept)
  const onlyKept = kept.filter((x) => !inCounted.has(x))
  const onlyCounted = counted.filter((x) => !inKept.has(x))
  return onlyKept.length + onlyCounted.length === 0 ? '' : `${label}: kept ${onlyKept.join(', ')}; counted ${onlyCounted.join(', ')}`
}

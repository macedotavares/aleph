// How full each calendar day is (TASKS.md, Calendar & dates, your answers
// of 2026-11-13; migration v27): the rows under each day, every level down,
// each block once, a trashed one and what hangs under it counting for
// nothing. Kept in `day_rows` as writes change it: triggers log the parents
// a write touches, and `settleDayRows` counts again the days above them
// before a read, so the busiest day is a seek at any size
// (docs/efficiency-audit.md).

import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, monthHeading, readDayHeading, type DayRows } from '@aleph/shared'
import { statement } from '../db/statements.js'
import type { Ctx } from './context.js'

/** Past this many logged parents, every day is counted again: one pass over the calendar beats a walk up from each. */
const WHOLE_PAST = 400

/** How deep a day's rows are walked: a clone placed under its own row can't loop it. */
const DEPTH = 64

const COUNT_UNDER = `
  WITH RECURSIVE sub(id, depth) AS (
    SELECT p.block_id, 1 FROM placements p WHERE p.parent_id = ? AND p.block_id NOT IN (SELECT block_id FROM trash)
    UNION
    SELECT p.block_id, sub.depth + 1 FROM placements p JOIN sub ON p.parent_id = sub.id
     WHERE sub.depth < ${DEPTH} AND p.block_id NOT IN (SELECT block_id FROM trash)
  )
  SELECT COUNT(DISTINCT id) FROM sub`

/** Every day of the calendar: a block under a month under a year under the Calendar. */
const ALL_DAYS = `
  SELECT DISTINCT pd.block_id FROM placements py
    JOIN placements pm ON pm.parent_id = py.block_id
    JOIN placements pd ON pd.parent_id = pm.block_id
   WHERE py.parent_id = '${DAYS_BLOCK_ID}'`

const IS_DAY = `
  SELECT EXISTS (
    SELECT 1 FROM placements pd
      JOIN placements pm ON pm.block_id = pd.parent_id
      JOIN placements py ON py.block_id = pm.parent_id
     WHERE pd.block_id = ? AND py.parent_id = '${DAYS_BLOCK_ID}')`

/** The days at or above `id`, along every place. */
function daysAbove(db: Database, id: string): string[] {
  const isDay = statement(db, IS_DAY, { pluck: true })
  const parents = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL', { pluck: true })
  const days: string[] = []
  const seen = new Set<string>()
  let level = [id]
  for (let depth = 0; depth <= DEPTH && level.length > 0; depth++) {
    const next: string[] = []
    for (const at of level) {
      if (seen.has(at) || at === DAYS_BLOCK_ID) continue
      seen.add(at)
      if (isDay.get(at) === 1) days.push(at)
      for (const p of parents.all(at) as string[]) next.push(p)
    }
    level = next
  }
  return days
}

/** A day's count, written; none kept for an empty day, or one in the trash. */
function recount(db: Database, day: string): void {
  const trashed = statement(db, 'SELECT EXISTS (SELECT 1 FROM trash WHERE block_id = ?)', { pluck: true }).get(day) === 1
  const rows = trashed ? 0 : (statement(db, COUNT_UNDER, { pluck: true }).get(day) as number)
  if (rows === 0) statement(db, 'DELETE FROM day_rows WHERE day_id = ?').run(day)
  else statement(db, 'INSERT INTO day_rows (day_id, rows) VALUES (?, ?) ON CONFLICT (day_id) DO UPDATE SET rows = excluded.rows').run(day, rows)
}

/** The counts brought up to the writes logged since they were last settled. */
export function settleDayRows(db: Database): void {
  if (db.readonly) return
  const pending = statement(db, 'SELECT id FROM day_rows_pending LIMIT ?', { pluck: true }).all(WHOLE_PAST + 1) as string[]
  if (pending.length === 0) return
  db.transaction(() => {
    if (pending.length > WHOLE_PAST || pending.includes('*')) {
      fillDayRows(db)
      return
    } else {
      const days = new Set<string>()
      for (const id of pending) for (const day of daysAbove(db, id)) days.add(day)
      for (const day of days) recount(db, day)
    }
    statement(db, 'DELETE FROM day_rows_pending').run()
  })()
}

/**
 * Every day's rows counted again, the log emptied: a statement a day, each a
 * seek down from it, which measured faster than one statement over the
 * whole calendar (2.7 ms against 21 ms at 8,052 blocks, 255 days).
 */
export function fillDayRows(db: Database): void {
  statement(db, 'DELETE FROM day_rows').run()
  for (const day of statement(db, ALL_DAYS, { pluck: true }).all() as string[]) recount(db, day)
  statement(db, 'DELETE FROM day_rows_pending').run()
}

/**
 * A load rests the log's triggers; the returned call puts them back and
 * counts every day as the load leaves it, in the jobs process that runs a
 * load, so the first picker after it reads its counts where it counted
 * every day on the main process (E35: 0.54 s at 500k).
 */
export function restDayRowsTriggers(db: Database): (count?: boolean) => void {
  const triggers = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'day_rows_*'")
    .all() as Array<{ name: string; sql: string }>
  for (const t of triggers) db.exec(`DROP TRIGGER ${t.name}`)
  return (count = true) => {
    for (const t of triggers) db.exec(t.sql)
    if (count) fillDayRows(db)
    else db.prepare("INSERT OR IGNORE INTO day_rows_pending (id) VALUES ('*')").run()
  }
}

/**
 * The rows under each day of a month that has any, by its day of the month,
 * and the busiest day of the whole calendar, which the picker scales its
 * bars to.
 */
export function getDayRows(ctx: Ctx, year: number, month: number): DayRows {
  const { db } = ctx
  settleDayRows(db)
  const busiest = (statement(db, 'SELECT MAX(rows) FROM day_rows', { pluck: true }).get() as number | null) ?? 0
  if (month < 1 || month > 12) return { days: [], busiest }
  const rows = statement(
    db,
    `SELECT b.content, r.rows FROM placements py
       JOIN blocks y ON y.id = py.block_id
       JOIN placements pm ON pm.parent_id = py.block_id
       JOIN blocks m ON m.id = pm.block_id
       JOIN placements pd ON pd.parent_id = pm.block_id
       JOIN blocks b ON b.id = pd.block_id
       JOIN day_rows r ON r.day_id = pd.block_id
      WHERE py.parent_id = ? AND y.content = ? AND m.content = ?`,
    { raw: true },
  ).all(DAYS_BLOCK_ID, String(year), monthHeading(year, month)) as Array<[string, number]>
  const days: Array<[number, number]> = []
  for (const [content, count] of rows) {
    // A day of this month, by its heading; anything else parked under the
    // month, or a day of another month, is skipped.
    const date = readDayHeading(content)
    if (date !== null && date.y === year && date.m === month) days.push([date.d, count])
  }
  return { days, busiest }
}

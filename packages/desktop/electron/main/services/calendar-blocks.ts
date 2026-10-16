// Which blocks are the calendar, and why nothing files or clones them.
//
// A year, a month or a day has one home: its place under Calendar. A mention
// of a date is a link to that home. It never becomes a clone of the day, and
// the day never gains a Library placement.
//
// Both used to happen. An @-mention of a day on its own row went through
// `convertToClone`, which placed the day under the row's parent and filed it
// in the Library besides. The Library placement then counted as canonical:
// opening the day from a pill landed on "Library › 25", and the next save
// moved the day's whole body under the Library, leaving a link in the
// calendar.
//
// Blocks written INSIDE a day are ordinary content and fall outside this
// rule. Only the three calendar levels are covered.

import type { Database } from 'better-sqlite3'
import { calendarIso, generateKeyBetween, readDayHeading, readMonthHeading, readYearHeading, type CalendarDay } from '@aleph/shared'
import { DAYS_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'

/**
 * The ids of every year, month and day, which no search lists (search.ts, and
 * the @ menu's matches, docs/plans/datetree-names.md). Calendar's id is a
 * fixed constant, inlined.
 */
export const CALENDAR_BLOCK_IDS_SQL = `
             SELECT y.block_id FROM placements y WHERE y.parent_id = '${DAYS_BLOCK_ID}'
             UNION SELECT m.block_id FROM placements m
               JOIN placements y ON m.parent_id = y.block_id
               WHERE y.parent_id = '${DAYS_BLOCK_ID}'
             UNION SELECT d.block_id FROM placements d
               JOIN placements m ON d.parent_id = m.block_id
               JOIN placements y ON m.parent_id = y.block_id
               WHERE y.parent_id = '${DAYS_BLOCK_ID}'`

/** Years, months and days: the first three levels under Calendar. */
const CALENDAR_BLOCKS_CTE =
  'WITH RECURSIVE cal(id, depth) AS ( ' +
  'SELECT block_id, 1 FROM placements WHERE parent_id = ? ' +
  'UNION ALL ' +
  'SELECT p.block_id, c.depth + 1 FROM placements p JOIN cal c ON p.parent_id = c.id WHERE c.depth < 3 ' +
  ') '

/**
 * True for a calendar year, month or day: Calendar is a parent, a
 * grandparent or a great-grandparent of one of its placements.
 *
 * Walked up from the block, three indexed lookups at most. The walk down
 * from Calendar (`CALENDAR_BLOCKS_CTE`) answers the same question, but the
 * planner scanned every placement at each of its levels, and the Library's
 * filing pass and the search filter ask it once per block: N² at load.
 */
export function isCalendarBlock(db: Database, blockId: string): boolean {
  const parentsOf = statement(db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL', {
    pluck: true,
  })
  let level = new Set([blockId])
  for (let depth = 1; depth <= 3; depth++) {
    const up = new Set<string>()
    for (const id of level) for (const p of parentsOf.all(id) as string[]) up.add(p)
    if (up.has(DAYS_BLOCK_ID)) return true
    level = up
  }
  return false
}

/**
 * Drop the Library placement of every calendar block: a day lives under
 * Calendar, whatever the file places in the Library. Idempotent, run on
 * every load.
 *
 * Safe to run blind: a calendar block is one by virtue of its placement under
 * Calendar, so it always keeps that one.
 */
export function dropCalendarBlocksFromLibrary(db: Database): void {
  db.prepare(
    `${CALENDAR_BLOCKS_CTE}DELETE FROM placements WHERE parent_id = ? AND block_id IN (SELECT id FROM cal)`,
  ).run(DAYS_BLOCK_ID, LIBRARY_BLOCK_ID)
}

// Date order (docs/plans/emacs-org-file.md, change 6): a new year, month or
// day goes in date order, and every load puts in order what the file holds
// out of it (a day typed in Emacs).

/**
 * Where a calendar row sorts among its siblings, at `depth` 1 (years), 2
 * (months) or 3 (days): the date its heading names (`2026`, `2026-09 …`,
 * `2026-09-24 …`, docs/plans/datetree-names.md), as a number. Null for a row
 * that is none of those, content written at that level, which keeps its place.
 */
export function calendarOrder(depth: number, content: string): number | null {
  if (depth === 1) return readYearHeading(content)
  if (depth === 2) {
    const month = readMonthHeading(content)
    return month === null ? null : month.y * 100 + month.m
  }
  const day = readDayHeading(content)
  return day === null ? null : day.y * 10000 + day.m * 100 + day.d
}

interface CalendarRow {
  id: string
  content: string
  position: string
}

function calendarRows(db: Database, parentId: string): CalendarRow[] {
  return db
    .prepare(
      'SELECT p.id AS id, b.content AS content, p.position AS position FROM placements p ' +
        'JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position ASC',
    )
    .all(parentId) as CalendarRow[]
}

/**
 * The position for a new year, month or day under `parentId`: right before
 * the first sibling that sorts after it, or else right after the last dated
 * one, ahead of any other rows that follow it.
 */
export function calendarPosition(db: Database, parentId: string, depth: number, content: string): string {
  const rows = calendarRows(db, parentId)
  const order = calendarOrder(depth, content)
  let at = rows.length
  if (order !== null) {
    const later = rows.findIndex(r => (calendarOrder(depth, r.content) ?? -1) > order)
    if (later !== -1) at = later
    else {
      let lastDated = rows.length - 1
      while (lastDated >= 0 && calendarOrder(depth, rows[lastDated]!.content) === null) lastDated -= 1
      if (lastDated !== -1) at = lastDated + 1
    }
  }
  return generateKeyBetween(rows[at - 1]?.position ?? null, rows[at]?.position ?? null)
}

/**
 * Put the calendar in date order: the years, the months in each year, the
 * days in each month. The dated rows trade places among the slots they hold,
 * so a row that is not a date keeps its own. Run on every load; a calendar
 * already in order is left alone.
 */
export function sortCalendar(db: Database): void {
  const setPosition = db.prepare('UPDATE placements SET position = ? WHERE id = ?')
  const blockOf = db.prepare('SELECT block_id FROM placements WHERE id = ?').pluck()
  const sortLevel = (parentId: string, depth: number): void => {
    const rows = calendarRows(db, parentId)
    const slots = rows.flatMap((r, i) => (calendarOrder(depth, r.content) === null ? [] : [i]))
    const dated = slots.map(i => rows[i]!)
    const sorted = [...dated].sort(
      (a, b) => calendarOrder(depth, a.content)! - calendarOrder(depth, b.content)!,
    )
    sorted.forEach((row, k) => {
      const slot = rows[slots[k]!]!
      if (row.id !== slot.id) setPosition.run(slot.position, row.id)
    })
    if (depth < 3) {
      for (const row of sorted) sortLevel(blockOf.get(row.id) as string, depth + 1)
    }
  }
  sortLevel(DAYS_BLOCK_ID, 1)
}

// --- days by date (docs/plans/datetime.md, DT1) -------------------------------

/** The date a calendar day's heading names, `2026-10-08`, or null when it names none. */
function dayIso(content: string): string | null {
  const day = readDayHeading(content)
  return day === null ? null : calendarIso(day)
}

/**
 * Every calendar day's date, `2026-10-08`, by block id: the rows three
 * levels under Calendar, each read from its own heading.
 */
export function calendarDayDates(db: Database): Map<string, string> {
  const rows = statement(
    db,
    `SELECT d.block_id AS id, dd.content AS content
       FROM placements y
       JOIN placements m ON m.parent_id = y.block_id
       JOIN placements d ON d.parent_id = m.block_id
       JOIN blocks dd ON dd.id = d.block_id
      WHERE y.parent_id = ?`,
  ).all(DAYS_BLOCK_ID) as Array<{ id: string; content: string }>
  const out = new Map<string, string>()
  for (const r of rows) {
    const iso = dayIso(r.content)
    if (iso !== null) out.set(r.id, iso)
  }
  return out
}

/**
 * Every calendar day with its date and the month and year it sits under:
 * for the renderer's day-year stylesheet (lib/day-years.ts) and the
 * continuous calendar (VZ2), in date order. A date two days share (a copy
 * an edit outside Aleph made) lists both, the one first in its month (the
 * one a date opens, `getOrCreateDate`) first.
 */
export function listCalendarDays(db: Database): CalendarDay[] {
  const rows = statement(
    db,
    `SELECT d.block_id AS id, d.id AS placementId, dd.content AS content, m.block_id AS monthId, y.block_id AS yearId
       FROM placements y
       JOIN placements m ON m.parent_id = y.block_id
       JOIN placements d ON d.parent_id = m.block_id
       JOIN blocks dd ON dd.id = d.block_id
      WHERE y.parent_id = ?
        AND d.block_id NOT IN (SELECT block_id FROM trash)
      ORDER BY y.position, m.position, d.position`,
  ).all(DAYS_BLOCK_ID) as Array<{ id: string; placementId: string; content: string; monthId: string; yearId: string }>
  const out: CalendarDay[] = []
  for (const r of rows) {
    const iso = dayIso(r.content)
    if (iso !== null) out.push({ blockId: r.id, placementId: r.placementId, iso, monthId: r.monthId, yearId: r.yearId })
  }
  // Stable: two days of one date keep the order of their places.
  return out.sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0))
}

/** The date of one calendar day, or null for any other block. */
export function calendarDayDate(db: Database, blockId: string): string | null {
  const content = statement(
    db,
    `SELECT dd.content
       FROM placements d
       JOIN blocks dd ON dd.id = d.block_id
       JOIN placements m ON m.block_id = d.parent_id
       JOIN placements y ON y.block_id = m.parent_id AND y.parent_id = ?
      WHERE d.block_id = ?
      LIMIT 1`,
    { pluck: true },
  ).get(DAYS_BLOCK_ID, blockId) as string | undefined
  return content === undefined ? null : dayIso(content)
}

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
import { MONTH_NAMES, generateKeyBetween, type CalendarDay } from '@aleph/shared'
import { DAYS_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/org'
import { statement } from '../db/statements.js'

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
 * Drop the Library placement of every calendar block. Idempotent, and run as
 * a repair pass on every load so a workspace written by an older build heals
 * on the next save.
 *
 * Safe to run blind: a calendar block is one by virtue of its placement under
 * Calendar, so it always keeps that one.
 */
export function dropCalendarBlocksFromLibrary(db: Database): void {
  db.prepare(
    `${CALENDAR_BLOCKS_CTE}DELETE FROM placements WHERE parent_id = ? AND block_id IN (SELECT id FROM cal)`,
  ).run(DAYS_BLOCK_ID, LIBRARY_BLOCK_ID)
}

// Date order (docs/plans/emacs-org-file.md, change 6). A new year, month or
// day used to go after the last one, so the calendar ran in the order days
// were first visited, in the file and on screen. It now keeps date order, and
// every load puts an older file in order.

/**
 * Where a calendar row sorts among its siblings, at `depth` 1 (years), 2
 * (months) or 3 (days): the year's number, the month's place in the year,
 * the day's number. Null for a row that is none of those, content written at
 * that level, which keeps its place.
 */
export function calendarOrder(depth: number, content: string): number | null {
  if (depth === 2) {
    const month = MONTH_NAMES.indexOf(content)
    return month === -1 ? null : month
  }
  return /^\d+$/u.test(content) ? Number(content) : null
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

/** A day's place as a date, or null when the levels don't read as one. */
function dayIso(year: string, month: string, day: string): string | null {
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(day)) return null
  const m = MONTH_NAMES.indexOf(month)
  if (m === -1) return null
  const d = Number(day)
  const dt = new Date(Date.UTC(Number(year), m, d))
  if (dt.getUTCMonth() !== m || dt.getUTCDate() !== d) return null
  return `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * Every calendar day's date, `2026-10-08`, by block id: Calendar › year ›
 * month › day, each level read from its text.
 */
export function calendarDayDates(db: Database): Map<string, string> {
  const rows = statement(
    db,
    `SELECT d.block_id AS id, yd.content AS year, md.content AS month, dd.content AS day
       FROM placements y
       JOIN blocks yd ON yd.id = y.block_id
       JOIN placements m ON m.parent_id = y.block_id
       JOIN blocks md ON md.id = m.block_id
       JOIN placements d ON d.parent_id = m.block_id
       JOIN blocks dd ON dd.id = d.block_id
      WHERE y.parent_id = ?`,
  ).all(DAYS_BLOCK_ID) as Array<{ id: string; year: string; month: string; day: string }>
  const out = new Map<string, string>()
  for (const r of rows) {
    const iso = dayIso(r.year, r.month, r.day)
    if (iso !== null) out.set(r.id, iso)
  }
  return out
}

/** Every calendar day with its date, for the renderer's day-year stylesheet (lib/day-years.ts). */
export function listCalendarDays(db: Database): CalendarDay[] {
  return [...calendarDayDates(db)].map(([blockId, iso]) => ({ blockId, iso }))
}

/** The date of one calendar day, or null for any other block. */
export function calendarDayDate(db: Database, blockId: string): string | null {
  const r = statement(
    db,
    `SELECT yd.content AS year, md.content AS month, dd.content AS day
       FROM placements d
       JOIN blocks dd ON dd.id = d.block_id
       JOIN placements m ON m.block_id = d.parent_id
       JOIN blocks md ON md.id = m.block_id
       JOIN placements y ON y.block_id = m.parent_id AND y.parent_id = ?
       JOIN blocks yd ON yd.id = y.block_id
      WHERE d.block_id = ?
      LIMIT 1`,
  ).get(DAYS_BLOCK_ID, blockId) as { year: string; month: string; day: string } | undefined
  return r === undefined ? null : dayIso(r.year, r.month, r.day)
}

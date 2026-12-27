// The calendar's headings, named as Org's datetree names them
// (docs/plans/datetree-names.md): a year `2026`, a month `2026-09 September`,
// a day `2026-09-24 Thursday`. The heading's text is the block's content, so
// `org-capture` files into the same days Aleph shows.
//
// Read by the date, as Org reads them: the word after it is not checked, so a
// heading a Portuguese Emacs wrote (`2026-09 setembro`) reads as September,
// and a day typed with the wrong weekday reads by its date. Where a row sits
// under Calendar says it is a year, a month or a day; these read which.

import { DAY_NAMES, MONTH_NAMES, formatDayLabel, type DayYear } from './day-label.js'
import { present } from './present'

/** A calendar date: `m` is 1–12. */
export interface CalendarDate {
  y: number
  m: number
  d: number
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** A month's heading: `2026-09 September`. `m` is 1–12. */
export function monthHeading(y: number, m: number): string {
  return `${y}-${pad(m)} ${String(MONTH_NAMES[m - 1])}`
}

/** A day's heading: `2026-09-24 Thursday`. */
export function dayHeading(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)} ${String(DAY_NAMES[new Date(y, m - 1, d).getDay()])}`
}

/** A year's number, from its heading `2026`; null for any other text. */
export function readYearHeading(text: string): number | null {
  const t = text.trim()
  return /^\d{4}$/u.test(t) ? Number(t) : null
}

/** A month's year and month, from `2026-09 <word>`; null for any other text. */
export function readMonthHeading(text: string): { y: number; m: number } | null {
  const match = /^(\d{4})-(\d{2}) [\p{L}\p{M}]+$/u.exec(text.trim())
  if (match === null) return null
  const m = Number(match[2])
  return m >= 1 && m <= 12 ? { y: Number(match[1]), m } : null
}

/** A day's date, from `2026-09-24 <word>`; null for any other text or an impossible date. */
export function readDayHeading(text: string): CalendarDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2}) [\p{L}\p{M}]+$/u.exec(text.trim())
  if (match === null) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? { y, m, d } : null
}

/**
 * Where a calendar heading sorts among its siblings, at `depth` 1 (years), 2
 * (months) or 3 (days): the date it names, as a number that sorts as the
 * dates do (`2026`, `202609`, `20260924`). Null for any other heading, such
 * as content written at that level, which keeps its place.
 */
export function calendarOrder(depth: number, heading: string): number | null {
  if (depth === 1) return readYearHeading(heading)
  if (depth === 2) {
    const month = readMonthHeading(heading)
    return month === null ? null : month.y * 100 + month.m
  }
  const day = readDayHeading(heading)
  return day === null ? null : day.y * 10000 + day.m * 100 + day.d
}

/** A day's date as `2026-09-24`. */
export function calendarIso({ y, m, d }: CalendarDate): string {
  return `${y}-${pad(m)}-${pad(d)}`
}

export type CalendarLevel = 'year' | 'month' | 'day'

/**
 * What a calendar row shows on screen, from its heading: "2026", "September",
 * "Thursday, 24 September", a day of another year with it. With the year
 * `always`, a month and a day both carry it ("September 2026"). Null when
 * the text doesn't read at its level.
 */
export function calendarLabel(level: CalendarLevel, text: string, withYear: DayYear = 'other-years'): string | null {
  if (level === 'year') {
    const y = readYearHeading(text)
    return y === null ? null : String(y)
  }
  if (level === 'month') {
    const month = readMonthHeading(text)
    if (month === null) return null
    const name = present(MONTH_NAMES[month.m - 1])
    return withYear === 'always' ? `${name} ${month.y}` : name
  }
  const day = readDayHeading(text)
  return day === null ? null : formatDayLabel(day.d, present(MONTH_NAMES[day.m - 1]), day.y, withYear)
}

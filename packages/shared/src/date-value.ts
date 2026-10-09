// A Date field's value (docs/plans/datetime.md, DT1): a day, a moment, or a
// range between two of them, in two forms.
//
// - The VALUE STRING the index keeps in `bpv.value`, sortable as text:
//   `2026-10-08`, `2026-10-08T14:00`, and a range as two joined by `/`
//   (`2026-10-08T14:00/2026-10-08T15:30`). A day's string is the ISO date
//   the index held before DT1, so stored days need no change.
// - The ORG form the file holds, an active timestamp Emacs's agenda reads:
//   `<2026-10-08 Thu>`, `<2026-10-08 Thu 14:00-15:30>`, and a range across
//   days as two stamps joined by `--`.

import { MONTH_NAMES, formatDayLabel } from './day-label.js'

export interface DateTime {
  y: number
  /** 1–12. */
  m: number
  d: number
  /** The time of day, or null for a whole day. */
  time: { h: number; min: number } | null
}

export interface DateValue {
  start: DateTime
  /** The range's end, or null for a single day or moment. */
  end: DateTime | null
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** A real calendar date: no month 13, no 30 February. */
function validDay(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

function validTime(h: number, min: number): boolean {
  return h >= 0 && h <= 23 && min >= 0 && min <= 59
}

/** `2026-10-08`. */
export function dayString(p: Pick<DateTime, 'y' | 'm' | 'd'>): string {
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

function pointString(p: DateTime): string {
  return p.time === null ? dayString(p) : `${dayString(p)}T${pad(p.time.h)}:${pad(p.time.min)}`
}

function parsePoint(s: string): DateTime | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s)
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (!validDay(y, mo, d)) return null
  if (m[4] === undefined) return { y, m: mo, d, time: null }
  const h = Number(m[4]), min = Number(m[5])
  return validTime(h, min) ? { y, m: mo, d, time: { h, min } } : null
}

/** The value string's value, or null when `s` isn't one. */
export function parseDateValue(s: string): DateValue | null {
  const parts = s.trim().split('/')
  if (parts.length > 2) return null
  const start = parsePoint(parts[0]!)
  if (start === null) return null
  if (parts.length === 1) return { start, end: null }
  const end = parsePoint(parts[1]!)
  return end === null ? null : normalizeDateValue({ start, end })
}

export function formatDateValue(v: DateValue): string {
  const n = normalizeDateValue(v)
  return n.end === null ? pointString(n.start) : `${pointString(n.start)}/${pointString(n.end)}`
}

/**
 * Before or after: by day, then by time, a whole day before any time on it.
 * Negative when `a` comes first.
 */
export function compareDateTimes(a: DateTime, b: DateTime): number {
  const da = dayString(a), db = dayString(b)
  if (da !== db) return da < db ? -1 : 1
  const ta = a.time === null ? -1 : a.time.h * 60 + a.time.min
  const tb = b.time === null ? -1 : b.time.h * 60 + b.time.min
  return ta - tb
}

/** An end before its start swaps with it; an end equal to it goes. */
export function normalizeDateValue(v: DateValue): DateValue {
  if (v.end === null) return v
  const c = compareDateTimes(v.start, v.end)
  if (c === 0) return { start: v.start, end: null }
  return c > 0 ? { start: v.end, end: v.start } : v
}

/** The value's first and last days, as ISO dates. */
export function dateValueDays(v: DateValue): [string, string] {
  return [dayString(v.start), dayString(v.end ?? v.start)]
}

/** The value's days, each as ISO, first to last. */
export function dateValueDayList(v: DateValue, max = 366): string[] {
  const [first, last] = dateValueDays(v)
  const out: string[] = []
  const at = new Date(Date.UTC(v.start.y, v.start.m - 1, v.start.d))
  for (let i = 0; i < max; i++) {
    const iso = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`
    out.push(iso)
    if (iso >= last) break
    at.setUTCDate(at.getUTCDate() + 1)
  }
  return first <= last ? out : [first]
}

// --- the Org form ------------------------------------------------------------

function dow(p: DateTime): string {
  return DOW[new Date(p.y, p.m - 1, p.d).getDay()]!
}

function hm(t: { h: number; min: number }): string {
  return `${pad(t.h)}:${pad(t.min)}`
}

function stamp(p: DateTime, extra: string): string {
  const time = p.time === null ? '' : ` ${hm(p.time)}`
  return `<${dayString(p)} ${dow(p)}${time}${extra}>`
}

/**
 * The value as an active Org timestamp. `cookies` (a repeater or a warning
 * delay, `+1w -2d`) go in the first stamp, where Emacs reads them.
 */
export function formatOrgDate(v: DateValue, cookies = ''): string {
  const n = normalizeDateValue(v)
  const extra = cookies.trim() === '' ? '' : ` ${cookies.trim()}`
  const { start, end } = n
  if (end === null) return stamp(start, extra)
  if (dayString(start) === dayString(end) && start.time !== null && end.time !== null) {
    return `<${dayString(start)} ${dow(start)} ${hm(start.time)}-${hm(end.time)}${extra}>`
  }
  return `${stamp(start, extra)}--${stamp(end, '')}`
}

/**
 * One active stamp: its date, a day name in any language (not checked), a
 * time or a span of times in one day, then cookies.
 */
const STAMP =
  /^<(\d{4})-(\d{2})-(\d{2})(?: +[^\s\d+\-.>][^\s>]*)?(?: +(\d{1,2}):(\d{2})(?:-(\d{1,2}):(\d{2}))?)?((?: +(?:(?:\.\+|\+\+|\+)\d+[hdwmy](?:\/\d+[hdwmy])?|--?\d+[hdwmy]))*) *>$/

interface ParsedStamp {
  point: DateTime
  /** The end of a span in one day, `14:00-15:30`. */
  spanEnd: DateTime | null
  cookies: string
}

function parseStamp(s: string): ParsedStamp | null {
  const m = STAMP.exec(s)
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (!validDay(y, mo, d)) return null
  let time: DateTime['time'] = null
  let spanEnd: DateTime | null = null
  if (m[4] !== undefined) {
    const h = Number(m[4]), min = Number(m[5])
    if (!validTime(h, min)) return null
    time = { h, min }
    if (m[6] !== undefined) {
      const eh = Number(m[6]), emin = Number(m[7])
      if (!validTime(eh, emin)) return null
      spanEnd = { y, m: mo, d, time: { h: eh, min: emin } }
    }
  }
  return { point: { y, m: mo, d, time }, spanEnd, cookies: (m[8] ?? '').trim() }
}

/**
 * The value an active Org timestamp holds, and the first stamp's cookies.
 * Null for anything else: an inactive stamp, text around the stamp, a date
 * that doesn't exist. A span inside one stamp can't also open a `--` range.
 */
export function parseOrgDate(text: string): { value: DateValue; cookies: string } | null {
  const s = text.trim()
  if (!s.startsWith('<') || !s.endsWith('>')) return null
  const join = s.indexOf('>--<')
  if (join === -1) {
    const one = parseStamp(s)
    if (one === null) return null
    return { value: normalizeDateValue({ start: one.point, end: one.spanEnd }), cookies: one.cookies }
  }
  const a = parseStamp(s.slice(0, join + 1))
  const b = parseStamp(s.slice(join + 3))
  if (a === null || b === null || a.spanEnd !== null || b.spanEnd !== null) return null
  return { value: normalizeDateValue({ start: a.point, end: b.point }), cookies: a.cookies }
}

// --- labels --------------------------------------------------------------------

function dayLabel(p: DateTime): string {
  return formatDayLabel(p.d, MONTH_NAMES[p.m - 1]!, p.y)
}

/**
 * The value as a cell shows it: "Thursday, 8 October", "Thursday, 8
 * October, 14:00", "Thursday, 8 October, 14:00–15:30", and a range across
 * days naming both: "Thursday, 8 October, 22:00 – Friday, 9 October, 01:00".
 */
export function dateValueLabel(v: DateValue): string {
  const { start, end } = normalizeDateValue(v)
  const first = start.time === null ? dayLabel(start) : `${dayLabel(start)}, ${hm(start.time)}`
  if (end === null) return first
  if (dayString(start) === dayString(end) && start.time !== null && end.time !== null) {
    return `${first}–${hm(end.time)}`
  }
  const last = end.time === null ? dayLabel(end) : `${dayLabel(end)}, ${hm(end.time)}`
  return `${first} – ${last}`
}


// --- a typed time ----------------------------------------------------------------

/**
 * A time of day as typed in a picker's time field: `14:00`, `14.00`, `14`,
 * `1430`, `14h`, `14h30`, `2pm`, `2:30 pm`, `12am`. Null for anything else.
 */
export function parseTimeOfDay(text: string): { h: number; min: number } | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, '')
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?h?(am|pm)?$/.exec(s)
  if (!m) return null
  let h = Number(m[1])
  const min = m[2] === undefined ? 0 : Number(m[2])
  if (m[3] !== undefined) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (m[3] === 'pm' ? 12 : 0)
  }
  return validTime(h, min) ? { h, min } : null
}

/** `14:00`. */
export function formatTimeOfDay(t: { h: number; min: number }): string {
  return hm(t)
}

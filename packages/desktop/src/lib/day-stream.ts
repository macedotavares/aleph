import { MONTH_NAMES, present } from '@aleph/shared'
// The continuous calendar's list (VZ2, docs/plans/virtualization.md; its end
// and folds, docs/plans/continuous-calendar-reach.md): the days ahead that
// exist past a week, then every date from a week ahead to a week back,
// newest first. Past that week the list holds the days that exist and the
// empty dates between them: a run of one or two as dates, a run of three or
// more as one fold. It ends at the oldest of them, and a date the person
// picked that it doesn't show joins it until the next date is picked.
// Dates are `YYYY-MM-DD` and the arithmetic is done in UTC, so a change of
// the clocks never makes a day 23 or 25 hours long. The list is built from
// day numbers (days since 1970-01-01 UTC), and a date's string is made once
// per entry.

const DAY_MS = 86_400_000

/**
 * How far ahead every day shows: a week after today (your answer,
 * 2026-10-16, from two weeks the same morning). Past it, only the days that
 * exist, and the picker for the rest.
 */
export const FUTURE_DAYS = 7

/** How far back every date shows: a week before today, as a week ahead does. */
const PAST_DAYS = 7

/** A run of this many dates never made, older than a week back, folds into one line. */
const FOLD_FROM = 3

/** A date the list shows: a day, or a date with no day made. `ahead` is past the week ahead. */
interface DayDate {
  kind: 'date'
  iso: string
  ahead: boolean
}

/** A run of dates never made, folded into one line: newest and oldest of them, and how many. */
export interface DayFold {
  kind: 'fold'
  newest: string
  oldest: string
  count: number
}

/** The list's last entry, under the oldest date it shows. */
interface DayEnd {
  kind: 'end'
}

type DayEntry = DayDate | DayFold | DayEnd

/** The list: its entries, newest first, and where each date and fold stands in them. */
export interface DayList {
  entries: readonly DayEntry[]
  /** Each date entry's index, by its date. */
  indexOfDate: ReadonlyMap<string, number>
  /** The folds' indexes, in the list's order. */
  folds: readonly number[]
}

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** A date on the user's clock as `YYYY-MM-DD`. */
export function isoOf(date: Date): string {
  return isoOfParts(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

function utc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): string {
  const date = new Date(ms)
  return isoOfParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
}

/** `iso` moved by `days`, either way. */
export function addDays(iso: string, days: number): string {
  return fromUtc(utc(iso) + days * DAY_MS)
}

/** Days from `from` to `to`: positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS)
}

/** The year, month and day of a date, as `getOrCreateDate` takes them. */
export function dateParts(iso: string): [number, number, number] {
  return iso.split('-').map(Number) as [number, number, number]
}

/** The date of a day number. */
const isoOfDay = (n: number): string => fromUtc(n * DAY_MS)

/** A year, month and day as `YYYY-MM-DD`, the year padded to four digits. */
export function isoOfParts(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

/** What the builders fill: the entries, and where the dates and folds stand in them. */
interface Build {
  entries: DayEntry[]
  indexOfDate: Map<string, number>
  folds: number[]
}

function pushDate(b: Build, n: number, ahead: boolean): void {
  const iso = isoOfDay(n)
  b.indexOfDate.set(iso, b.entries.length)
  b.entries.push({ kind: 'date', iso, ahead })
}

/** The dates past the week ahead that the list holds, newest first. */
function aheadEntries(b: Build, dates: readonly number[], top: number): void {
  for (const n of dates) if (n > top) pushDate(b, n, true)
}

/** Every date from the week ahead to the week back. */
function nearEntries(b: Build, top: number, back: number): void {
  for (let n = top; n >= back; n--) pushDate(b, n, false)
}

/** The dates before the week back: each held date, and the run between two as dates or a fold. */
function pastEntries(b: Build, dates: readonly number[], back: number): void {
  let prev = back
  for (const n of dates) {
    if (n >= back) continue
    const run = prev - n - 1
    if (run >= FOLD_FROM) {
      b.folds.push(b.entries.length)
      b.entries.push({ kind: 'fold', newest: isoOfDay(prev - 1), oldest: isoOfDay(n + 1), count: run })
    } else {
      for (let m = prev - 1; m > n; m--) pushDate(b, m, false)
    }
    pushDate(b, n, false)
    prev = n
  }
}

/**
 * The list for `today`: the dates of `days` (the days that exist) and of
 * `shown` (the date revealed last) laid out as the file's header says.
 */
export function dayList(today: string, days: readonly string[], shown: ReadonlySet<string>): DayList {
  const unique = new Set<number>()
  for (const iso of days) unique.add(utc(iso) / DAY_MS)
  for (const iso of shown) unique.add(utc(iso) / DAY_MS)
  const dates = [...unique].sort((a, b) => b - a)
  const now = utc(today) / DAY_MS
  const top = now + FUTURE_DAYS
  const back = now - PAST_DAYS
  const b: Build = { entries: [], indexOfDate: new Map(), folds: [] }
  aheadEntries(b, dates, top)
  nearEntries(b, top, back)
  pastEntries(b, dates, back)
  b.entries.push({ kind: 'end' })
  return { entries: b.entries, indexOfDate: b.indexOfDate, folds: b.folds }
}

/** A date's entry in the list, or null when the list shows no entry of its own for it. */
export function dayIndex(list: DayList, iso: string): number | null {
  return list.indexOfDate.get(iso) ?? null
}

/** A date's entry, or the fold that stands for it, or null past the list's end. */
export function entryHolding(list: DayList, iso: string): number | null {
  const own = dayIndex(list, iso)
  if (own !== null) return own
  // The folds run newest first: the first whose oldest date is not after `iso`.
  let lo = 0
  let hi = list.folds.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const at = present(list.folds[mid])
    const fold = list.entries[at] as DayFold
    if (iso > fold.newest) hi = mid - 1
    else if (iso < fold.oldest) lo = mid + 1
    else return at
  }
  return null
}

/** The date an entry stands at: a date's own, a fold's newest, the end's the entry above it. */
export function entryDate(list: DayList, index: number): string {
  const entry = present(list.entries[index])
  if (entry.kind === 'date') return entry.iso
  if (entry.kind === 'fold') return entry.newest
  return entryDate(list, index - 1)
}

/** A range of dates as words: "3–14 September", "28 August – 14 September", the year only when it isn't `thisYear`. */
export function dateRangeLabel(from: string, to: string, thisYear: number): string {
  const [y1, m1, d1] = dateParts(from)
  const [y2, m2, d2] = dateParts(to)
  const month = (m: number) => present(MONTH_NAMES[m - 1])
  if (y1 !== y2) return `${d1} ${month(m1)} ${y1} – ${d2} ${month(m2)} ${y2}`
  const year = y1 === thisYear ? '' : ` ${y1}`
  if (m1 === m2) return `${d1}–${d2} ${month(m1)}${year}`
  return `${d1} ${month(m1)} – ${d2} ${month(m2)}${year}`
}

/** A fold's line: "19 days with nothing written, 11–29 November". */
export function foldLabel(fold: DayFold, thisYear: number): string {
  return `${fold.count.toLocaleString('en')} days with nothing written, ${dateRangeLabel(fold.oldest, fold.newest, thisYear)}`
}
/** How far ahead of today a day past the list's week is: "In 3 weeks". */
export function aheadLabel(today: string, iso: string): string {
  const days = daysBetween(today, iso)
  if (days < FUTURE_DAYS) return days === 1 ? 'Tomorrow' : `In ${days} days`
  if (days < 60) {
    const weeks = Math.round(days / 7)
    return weeks === 1 ? 'In a week' : `In ${weeks} weeks`
  }
  if (days < 365) {
    const months = Math.round(days / 30.4)
    return months === 1 ? 'In a month' : `In ${months} months`
  }
  const years = Math.round(days / 365.25)
  return years === 1 ? 'In a year' : `In ${years} years`
}

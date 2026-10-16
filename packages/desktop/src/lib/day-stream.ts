// The continuous calendar's list (VZ2, docs/plans/virtualization.md): one
// entry per date, newest first, over a range that grows. Dates are
// `YYYY-MM-DD` and the arithmetic is done in UTC, so a change of the
// clocks never makes a day 23 or 25 hours long.

const DAY_MS = 86_400_000

/** A year of days either side of what the workspace holds, at first. */
export const RANGE_MARGIN_DAYS = 365

/** How far the list grows into the past as the scroll nears its end. */
export const GROW_DAYS = 365

/** The list grows when the view comes within this many entries of its end. */
export const GROW_WITHIN = 30

/** The newest and the oldest date the list holds; `top` is index 0. */
export interface DayRange {
  top: string
  bottom: string
}

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** A date on the user's clock as `YYYY-MM-DD`. */
export function isoOf(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`
}

function utc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): string {
  const date = new Date(ms)
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`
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

/**
 * The range at first: a year after the later of today and the newest day,
 * to a year before the earlier of today and the oldest one.
 */
export function initialRange(today: string, days: readonly string[]): DayRange {
  let newest = today
  let oldest = today
  for (const iso of days) {
    if (iso > newest) newest = iso
    if (iso < oldest) oldest = iso
  }
  return { top: addDays(newest, RANGE_MARGIN_DAYS), bottom: addDays(oldest, -RANGE_MARGIN_DAYS) }
}

/** How many dates the range holds. */
export function rangeCount(range: DayRange): number {
  return daysBetween(range.bottom, range.top) + 1
}

/** The date at an index: 0 is the top, the newest. */
export function dateAt(range: DayRange, index: number): string {
  return addDays(range.top, -index)
}

/** The index of a date; outside the range it falls below 0 or past the end. */
export function indexOfDate(range: DayRange, iso: string): number {
  return daysBetween(iso, range.top)
}

/**
 * The range grown to hold `iso` with a margin past it, or the same range
 * when it holds it already. Growing the top moves every index, so a caller
 * lands the view on a date after it.
 */
export function rangeHolding(range: DayRange, iso: string): DayRange {
  if (iso <= range.top && iso >= range.bottom) return range
  return {
    top: iso > range.top ? addDays(iso, GROW_WITHIN) : range.top,
    bottom: iso < range.bottom ? addDays(iso, -GROW_DAYS) : range.bottom,
  }
}

/** The range grown into the past, when the last index on screen nears its end. */
export function rangeGrownDown(range: DayRange, lastShown: number): DayRange {
  if (lastShown < rangeCount(range) - GROW_WITHIN) return range
  return { top: range.top, bottom: addDays(range.bottom, -GROW_DAYS) }
}

import { present } from '@aleph/shared'
// The continuous calendar's list (VZ2, docs/plans/virtualization.md): the
// days ahead that exist past a week, then one entry per date from a week
// ahead down, newest first, over a range that grows into the past.
// Dates are `YYYY-MM-DD` and the arithmetic is done in UTC, so a change of
// the clocks never makes a day 23 or 25 hours long.

const DAY_MS = 86_400_000

/** A year of days before the oldest the workspace holds, at first. */
const RANGE_MARGIN_DAYS = 365

/**
 * How far ahead every day shows: a week after today (your answer,
 * 2026-10-16, from two weeks the same morning). Past it, only the days that
 * exist, and the picker for the rest.
 */
export const FUTURE_DAYS = 7

/** How far the list grows into the past as the scroll nears its end. */
export const GROW_DAYS = 365

/** The list grows when the view comes within this many entries of its end. */
const GROW_WITHIN = 30

/** Every date from `top` down to `bottom`, newest first; `top` is its first. */
export interface DayRange {
  top: string
  bottom: string
}

/**
 * The list: the days past the range's top that exist, newest first, then
 * every date of the range. Index 0 is the furthest day ahead.
 */
export interface DayList {
  far: readonly string[]
  range: DayRange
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
 * The range at first: a week after today, to a year before the earlier
 * of today and the oldest day.
 */
export function initialRange(today: string, days: readonly string[]): DayRange {
  let oldest = today
  for (const iso of days) if (iso < oldest) oldest = iso
  return { top: addDays(today, FUTURE_DAYS), bottom: addDays(oldest, -RANGE_MARGIN_DAYS) }
}

/** The list over a range: the days past its top among `days`, newest first, once each. */
export function dayList(range: DayRange, days: readonly string[]): DayList {
  const far = [...new Set(days.filter((iso) => iso > range.top))].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
  return { far, range }
}

/** How many dates the range holds. */
export function rangeCount(range: DayRange): number {
  return daysBetween(range.bottom, range.top) + 1
}

/** How many entries the list holds. */
export function listCount(list: DayList): number {
  return list.far.length + rangeCount(list.range)
}

/** The date at an index of the range: 0 is its top. */
export function dateAt(range: DayRange, index: number): string {
  return addDays(range.top, -index)
}

/** The date of the list's entry at `index`. */
export function entryDate(list: DayList, index: number): string {
  return index < list.far.length ? present(list.far[index]) : dateAt(list.range, index - list.far.length)
}

/** The list's entry for a date, or null for a date it doesn't hold. */
export function entryIndex(list: DayList, iso: string): number | null {
  const far = list.far.indexOf(iso)
  if (far >= 0) return far
  if (iso > list.range.top || iso < list.range.bottom) return null
  return list.far.length + daysBetween(iso, list.range.top)
}

/**
 * The range grown to hold `iso`: into the past with a margin past it, or
 * up to it ahead (Next day stepping past the top). The same range when it
 * holds it already.
 */
export function rangeHolding(range: DayRange, iso: string): DayRange {
  if (iso <= range.top && iso >= range.bottom) return range
  return {
    top: iso > range.top ? iso : range.top,
    bottom: iso < range.bottom ? addDays(iso, -GROW_DAYS) : range.bottom,
  }
}

/** The range grown into the past, when the last date on screen nears its end. */
export function rangeGrownDown(range: DayRange, lastShown: number): DayRange {
  if (lastShown < rangeCount(range) - GROW_WITHIN) return range
  return { top: range.top, bottom: addDays(range.bottom, -GROW_DAYS) }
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

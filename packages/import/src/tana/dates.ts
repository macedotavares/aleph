// The dates Tana writes: a day, a moment, a range of two, or a whole week,
// month or year. Its reference names only the day (`2026-10-15`); the others
// are what its journal holds, so each is read where it can be and left as
// text where it can't.

import { addIsoDays, dayString, formatDateValue, isIsoDate, parseDateValue, wallTime, weekStartOf, type DateValue } from '@aleph/shared'

type TanaPeriod = 'day' | 'week' | 'month' | 'year'

export interface TanaDate {
  period: TanaPeriod
  /** The first day and the last, and the times where the date holds them. */
  value: DateValue
}

const two = (n: number): string => String(n).padStart(2, '0')

/** The Monday of an ISO week. */
function weekStart(year: number, week: number): string {
  // 4 January is always in week 1.
  return addIsoDays(weekStartOf(`${String(year)}-01-04`), (week - 1) * 7)
}

function wholePeriod(period: TanaPeriod, from: string, to: string): TanaDate | null {
  const value = parseDateValue(`${from}/${to}`)
  return value === null ? null : { period, value }
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function readPeriod(text: string): TanaDate | null {
  const week = /^(\d{4})-?W(\d{1,2})$/u.exec(text)
  if (week !== null) {
    const n = Number(week[2])
    if (n < 1 || n > 53) return null
    const start = weekStart(Number(week[1]), n)
    return wholePeriod('week', start, addIsoDays(start, 6))
  }
  const month = /^(\d{4})-(\d{2})$/u.exec(text)
  if (month !== null) {
    const start = `${text}-01`
    if (!isIsoDate(start)) return null
    return wholePeriod('month', start, `${text}-${two(lastDayOfMonth(Number(month[1]), Number(month[2])))}`)
  }
  return /^\d{4}$/u.test(text) ? wholePeriod('year', `${text}-01-01`, `${text}-12-31`) : null
}

/** One end of a date in the form `parseDateValue` reads: a moment that names its zone is told in `zone`. */
function pointIn(text: string, zone: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/u.exec(text)
  if (m === null) return text
  const [, day, time, offset] = m
  if (offset === undefined) return `${String(day)}T${String(time)}`
  const at = Date.parse(`${String(day)}T${String(time)}:00${offset === 'Z' ? 'Z' : `${offset.slice(0, 3)}:${offset.slice(-2)}`}`)
  if (Number.isNaN(at)) return text
  const w = wallTime(at, zone)
  return `${dayString(w)}T${two(w.h)}:${two(w.min)}`
}

/** The date `text` says, or null when it says none this reads. */
export function readTanaDate(text: string, zone: string): TanaDate | null {
  const trimmed = text.trim()
  const period = readPeriod(trimmed)
  if (period !== null) return period
  const value = parseDateValue(
    trimmed
      .split('/')
      .map((end) => pointIn(end.trim(), zone))
      .join('/'),
  )
  return value === null ? null : { period: 'day', value }
}

/** A journal part's date: one with a time is its day's. */
export function readJournalDate(text: string, granularity: string | undefined, zone: string): TanaDate | null {
  const date = readTanaDate(text, zone)
  if (date?.period !== 'day' || granularity === undefined) return date
  const day = dayString(date.value.start)
  if (granularity === 'week') {
    const start = weekStartOf(day)
    return wholePeriod('week', start, addIsoDays(start, 6))
  }
  if (granularity === 'month') return readPeriod(day.slice(0, 7))
  if (granularity === 'year') return readPeriod(day.slice(0, 4))
  return date
}

/** The day a date starts on, in ISO form. */
export const firstDay = (date: TanaDate): string => dayString(date.value.start)

/** The date as the index keeps a Date field's value. */
export const dateValueText = (date: TanaDate): string => formatDateValue(date.value)

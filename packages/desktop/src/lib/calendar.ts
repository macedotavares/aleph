// ---------------------------------------------------------------------------
// Calendar formatting helpers — shared across Outliner, OutlineItem, and the
// references / breadcrumb components.
// ---------------------------------------------------------------------------

import { DAYS_BLOCK_ID, TAGS_BLOCK_ID, displayTagName, type AncestorEntry } from '@aleph/shared'
import { contentToPlainText } from './render-links.js'

export interface CalendarMeta {
  year?: number
  monthName?: string
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function formatDayLabel(dayNum: number, monthName: string, year: number): string {
  const monthIndex = MONTH_NAMES.indexOf(monthName)
  if (monthIndex === -1) return String(dayNum)
  const date = new Date(year, monthIndex, dayNum)
  const weekday = DAY_NAMES[date.getDay()]
  return `${weekday}, ${dayNum} ${monthName}`
}

// Render an ISO `YYYY-MM-DD` string in the same human form day blocks
// use everywhere else (`Friday, 8 May`). Falls back to the raw string if
// the input doesn't parse — defensive against migration leftovers and
// out-of-range dates.
export function formatIsoDateLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return iso
  const year = parseInt(m[1]!, 10)
  const month = parseInt(m[2]!, 10)
  const day = parseInt(m[3]!, 10)
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return iso
  if (month < 1 || month > 12 || day < 1 || day > 31) return iso
  const monthName = MONTH_NAMES[month - 1]
  if (!monthName) return iso
  return formatDayLabel(day, monthName, year)
}

// Inverse: a `YYYY-MM-DD` ISO string from a year/month/day triple. Used
// when we hand a calendar pick (1-indexed month) to the storage layer
// where bpv.value lives as ISO for sortable comparisons.
export function isoDateString(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${year}-${mm}-${dd}`
}

// Parse a `YYYY-MM-DD` string into a Date for consumption by components
// that expect a `Date` (e.g. CalendarDatePicker's `selected` prop).
export function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return null
  const year = parseInt(m[1]!, 10)
  const month = parseInt(m[2]!, 10)
  const day = parseInt(m[3]!, 10)
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return null
  return new Date(year, month - 1, day)
}

export function parseDateFromCalendar(year: number, monthName: string, day: number): Date | null {
  const monthIndex = MONTH_NAMES.indexOf(monthName)
  if (monthIndex === -1) return null
  return new Date(year, monthIndex, day)
}

// A block is a "day node" if its parent chain is `Calendar > <year> > <month>`
// and its content is a numeric day. Detecting this from ancestors lets us
// surface the human-readable "Friday, 1 May" form anywhere a day node is
// rendered (references list, breadcrumbs, …) without a separate query.
export function dayContextFromAncestors(
  ancestors: AncestorEntry[],
): { year: number; monthName: string } | null {
  if (ancestors.length < 3) return null
  const monthEntry = ancestors[ancestors.length - 1]
  const yearEntry = ancestors[ancestors.length - 2]
  const calendarEntry = ancestors[ancestors.length - 3]
  if (!monthEntry || !yearEntry || !calendarEntry) return null
  if (calendarEntry.blockId !== DAYS_BLOCK_ID) return null
  if (!MONTH_NAMES.includes(monthEntry.content)) return null
  const year = parseInt(yearEntry.content, 10)
  if (Number.isNaN(year)) return null
  return { year, monthName: monthEntry.content }
}

export function formatDayNodeLabel(content: string, ancestors: AncestorEntry[]): string | null {
  const trimmed = content.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const ctx = dayContextFromAncestors(ancestors)
  if (!ctx) return null
  return formatDayLabel(parseInt(trimmed, 10), ctx.monthName, ctx.year)
}

// Unified label formatter: day blocks render in their human form
// ("Friday, 8 May") when the ancestor chain provides calendar context;
// everything else falls back to the canonical plain-text content. This
// is the helper to reach for from surfaces that today still show raw
// content (autocomplete results, search results, sidebar pinned tree)
// instead of the formatted form. Returns "" only for empty content —
// callers can decide how to render the empty case (e.g. "(untitled)").
export function formatBlockLabel(content: string, ancestors: AncestorEntry[] = []): string {
  // A tag's block, directly under the Tags anchor: its name, with spaces.
  if (ancestors[ancestors.length - 1]?.blockId === TAGS_BLOCK_ID) return displayTagName(content)
  return formatDayNodeLabel(content, ancestors) ?? contentToPlainText(content)
}

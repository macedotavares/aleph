// ---------------------------------------------------------------------------
// Calendar formatting helpers — shared across Outliner, OutlineItem, and the
// references / breadcrumb components.
// ---------------------------------------------------------------------------

import { DAYS_BLOCK_ID, type AncestorEntry } from '@aleph/shared'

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

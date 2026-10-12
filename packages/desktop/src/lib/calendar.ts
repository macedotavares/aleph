// ---------------------------------------------------------------------------
// Calendar formatting helpers — shared across Outliner, OutlineItem, and the
// references / breadcrumb components.
// ---------------------------------------------------------------------------

import { DAYS_BLOCK_ID, MONTH_NAMES, TAGS_BLOCK_ID, displayTagName, formatDayLabel, type AncestorEntry } from '@aleph/shared'
import { contentToPlainText } from './render-links.js'

// The day's name is `@aleph/shared`'s, so the main process names it the same.
export { DAY_NAMES, MONTH_NAMES, formatDayLabel } from '@aleph/shared'

export interface CalendarMeta {
  year?: number
  monthName?: string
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

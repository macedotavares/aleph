// A date mention's label names no year ("Friday, 25 September"): the label is
// written into the file as the link's text, and one that named the year
// would change meaning with the calendar. On screen the year shows when the
// day's year isn't this one (Miguel's answer of 2026-10-09, TASKS.md). As
// the link tints are (lib/link-tints.ts), it is a stylesheet: one rule per
// year, naming the links to every day of it, drawing the year after the
// label. The text in the row stays the label as written.

import type { CalendarDay } from '@aleph/shared'

/**
 * The stylesheet that draws a year after each link to a day outside `year`.
 * Rules are grouped by year and ordered, so the same calendar writes the
 * same text.
 */
export function dayYearCss(days: ReadonlyArray<Pick<CalendarDay, 'blockId' | 'iso'>>, year: number): string {
  const idsByYear = new Map<string, string[]>()
  for (const { blockId, iso } of days) {
    const y = iso.slice(0, 4)
    if (!/^\d{4}$/.test(y) || Number(y) === year) continue
    const ids = idsByYear.get(y)
    if (ids === undefined) idsByYear.set(y, [blockId])
    else ids.push(blockId)
  }
  return [...idsByYear]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([y, ids]) => {
      const selectors = ids.sort().map((id) => `.inline-link[data-link-id="${id}"]::after`).join(',\n')
      return `${selectors} {\n  content: " ${y}";\n}`
    })
    .join('\n')
}

import { MONTH_NAMES, formatDayLabel, type BlockWithPlacement } from '@aleph/shared'
import { dayContextFromAncestors, formatBlockLabel } from './calendar.js'
import { parseNaturalDate } from './natural-dates.js'

/**
 * A row of the @ menu: a result, and the label its link takes. A date typed
 * in words that has no day yet is a row with no result: picking it makes
 * the day (docs/plans/datetime.md, DT2).
 */
export interface MentionRow {
  result: BlockWithPlacement | null
  label: string
  /** For a row of one of the node's other names: its main name, shown beside it. */
  mainName?: string
  /** The day a date row links, made when picked. */
  day?: { y: number; m: number; d: number }
}

/** The date a result is, when it is a calendar day. */
function dayOf(result: BlockWithPlacement): { y: number; m: number; d: number } | null {
  const ctx = dayContextFromAncestors(result.ancestors ?? [])
  const d = Number(result.block.content)
  if (ctx === null || !Number.isInteger(d)) return null
  return { y: ctx.year, m: MONTH_NAMES.indexOf(ctx.monthName) + 1, d }
}

/**
 * The @ menu's rows: each result's own, labelled with its title ("Friday,
 * 8 May" for a day), then one per other name the query matched, whose link
 * takes that name (docs/plans/other-names.md). A query that is a date in
 * words ("next friday", "amanhã") puts that day first.
 */
export function mentionRows(results: readonly BlockWithPlacement[], query: string | null = null, now = new Date()): MentionRow[] {
  const rows: MentionRow[] = []
  for (const result of results) {
    const label = formatBlockLabel(result.block.content, result.ancestors) || result.block.id.slice(0, 8)
    rows.push({ result, label })
    for (const name of result.matchedNames ?? []) rows.push({ result, label: name, mainName: label })
  }
  const date = query === null ? null : parseNaturalDate(query, now)
  if (date === null) return rows
  const { y, m, d } = date.start
  const label = formatDayLabel(d, MONTH_NAMES[m - 1]!, y)
  const found = rows.findIndex(r => r.result !== null && r.mainName === undefined && sameDay(dayOf(r.result), y, m, d))
  if (found !== -1) return [rows[found]!, ...rows.filter((_, i) => i !== found)]
  return [{ result: null, label, day: { y, m, d } }, ...rows]
}

function sameDay(a: { y: number; m: number; d: number } | null, y: number, m: number, d: number): boolean {
  return a !== null && a.y === y && a.m === m && a.d === d
}

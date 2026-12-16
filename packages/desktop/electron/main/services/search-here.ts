// Where a search node sits, read into its query: "this node" and "this
// node's parent" (FD2, docs/plans/fields.md), named by the blocks above it,
// and "this day" (#1587, docs/plans/day-search-clause.md), the date of the
// Calendar day above it.

import type { SearchQuery, ThisNode } from '@aleph/shared'
import { THIS_NODE, holdsThisDay, resolveThisDay, resolveThisNodes } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { calendarDayDate } from './calendar-blocks.js'
import type { Ctx } from './context.js'

/**
 * A search row a day draws from no block (./drawn-template.ts): `under`, the
 * block it stands under, which may be a drawn row with no block yet; `day`,
 * the day that draws it.
 */
export interface DrawnAt {
  under: string
  day: string
}

/** How far up the walk to a search's day goes, at most. */
const DAY_WALK_STEPS = 100

function parentOf(ctx: Ctx, id: string): string | null {
  return (
    (statement(ctx.db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL ORDER BY rowid LIMIT 1', {
      pluck: true,
    }).get(id) as string | undefined) ?? null
  )
}

/**
 * The nearest Calendar day at or above `from`, through first places, and its
 * date; null with no day above it.
 */
function thisDayOf(ctx: Ctx, from: string | null): { id: string; iso: string } | null {
  const seen = new Set<string>()
  for (let id = from, steps = 0; id !== null && !seen.has(id) && steps < DAY_WALK_STEPS; id = parentOf(ctx, id), steps++) {
    seen.add(id)
    const iso = calendarDayDate(ctx.db, id)
    if (iso !== null) return { id, iso }
  }
  return null
}

/**
 * The query with what it reads from where the search node sits named: "this
 * node" and "this node's parent" by the blocks the search node sits under
 * (its first place's parent, and that block's), and "this day" by the date
 * of the nearest day above. A search node with no parent, or no day above,
 * finds nothing for such a clause. `dayId`: the day it read, when it reads one.
 */
export function searchHere(ctx: Ctx, blockId: string, query: SearchQuery, drawn?: DrawnAt): { query: SearchQuery; dayId: string | null } {
  if (query.filter === null) return { query, dayId: null }
  const here = drawn?.under ?? parentOf(ctx, blockId)
  const resolve = (which: ThisNode): string | null => (which === THIS_NODE ? here : here === null ? null : parentOf(ctx, here))
  // An id no block has: the clause matches nothing.
  let filter = resolveThisNodes(query.filter, resolve, '00000000-0000-0000-0000-000000000000')
  if (!holdsThisDay(filter)) return { query: { ...query, filter }, dayId: null }
  const day = drawn !== undefined ? drawnDay(ctx, drawn.day) : thisDayOf(ctx, here)
  filter = resolveThisDay(filter, day?.iso ?? null)
  return { query: { ...query, filter }, dayId: day?.id ?? null }
}

/** The day that draws a search row, and its date. */
function drawnDay(ctx: Ctx, day: string): { id: string; iso: string } | null {
  const iso = calendarDayDate(ctx.db, day)
  return iso === null ? null : { id: day, iso }
}

/** The query as it reads where the search node sits (`searchHere`). */
export function thisNodesOf(ctx: Ctx, blockId: string, query: SearchQuery, drawn?: DrawnAt): SearchQuery {
  return searchHere(ctx, blockId, query, drawn).query
}

/** The date of the day a search node sits on, at or above its first place's parent; null on no day. */
export function searchDayOf(ctx: Ctx, blockId: string): string | null {
  return thisDayOf(ctx, parentOf(ctx, blockId))?.iso ?? null
}

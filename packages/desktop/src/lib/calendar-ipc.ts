// The Calendar's own reads from the main process, beside `ipc.ts`.

import type { BlockWithPlacement, CalendarLevelTags, DrawnTemplate, SearchQuery } from '@aleph/shared'
import { invoke } from './ipc.js'

/** The tag each Calendar level gives its nodes now (Settings › Calendar, docs/plans/calendar-tags.md). */
export async function getCalendarTags(): Promise<CalendarLevelTags> {
  return invoke<CalendarLevelTags>('get_calendar_tags')
}

/** The Template rows the day `nodeId` draws from no block (docs/plans/calendar-tags.md, part 3); null for a node that draws none. */
export async function getDrawnTemplate(nodeId: string): Promise<DrawnTemplate | null> {
  return invoke<DrawnTemplate | null>('get_drawn_template', { nodeId })
}

/**
 * The results of a search row a day draws from no block (part 4): the
 * Template search `sourceId`, run as if it stood under `under` on the day
 * `day`. Run whole at each ask, and kept nowhere.
 */
export async function executeDrawnSearch(sourceId: string, under: string, day: string, query: SearchQuery): Promise<BlockWithPlacement[]> {
  return invoke<BlockWithPlacement[]>('execute_drawn_search', { sourceId, under, day, query })
}

/** The date of the Calendar day the search node `blockId` sits on, or null on no day ("this day", #1587). */
export async function searchDayOf(blockId: string): Promise<string | null> {
  return invoke<string | null>('search_day_of', { blockId })
}

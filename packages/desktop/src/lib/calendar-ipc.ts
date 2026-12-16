// The Calendar's own reads from the main process, beside `ipc.ts`.

import type { CalendarLevelTags, DrawnTemplate } from '@aleph/shared'
import { invoke } from './ipc.js'

/** The tag each Calendar level gives its nodes now (Settings › Calendar, docs/plans/calendar-tags.md). */
export async function getCalendarTags(): Promise<CalendarLevelTags> {
  return invoke<CalendarLevelTags>('get_calendar_tags')
}

/** The Template rows the day `nodeId` draws from no block (docs/plans/calendar-tags.md, part 3); null for a node that draws none. */
export async function getDrawnTemplate(nodeId: string): Promise<DrawnTemplate | null> {
  return invoke<DrawnTemplate | null>('get_drawn_template', { nodeId })
}

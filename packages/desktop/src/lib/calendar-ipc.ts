// The Calendar's own reads from the main process, beside `ipc.ts`.

import type { CalendarLevelTags } from '@aleph/shared'
import { invoke } from './ipc.js'

/** The tag each Calendar level gives its nodes now (Settings › Calendar, docs/plans/calendar-tags.md). */
export async function getCalendarTags(): Promise<CalendarLevelTags> {
  return invoke<CalendarLevelTags>('get_calendar_tags')
}

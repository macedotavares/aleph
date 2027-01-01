// What a page calls a node of its author's Calendar (docs/plans/published-colours-and-days.md):
// a day's `content` is the heading in its author's file, `2026-12-26 Saturday`, which Aleph
// shows as "Saturday, 26 December 2026". The server's clock is never read, so a page's words
// don't change with the date.

import { calendarLabel, type CalendarLevel, type PublishedBlock } from '@aleph/shared'

/** Whether a month or a day says its year, which the row above it says when that is one too. */
export type Year = 'always' | 'never'

const LEVELS: readonly unknown[] = ['year', 'month', 'day'] satisfies CalendarLevel[]
const isLevel = (word: unknown): word is CalendarLevel => LEVELS.includes(word)

/** An instance from before the format named `calendar` stored whatever it held. */
type Unjudged = Pick<PublishedBlock, 'content' | 'kind'> & { calendar?: unknown }

/** The name of a year, a month or a day in words; null for any other node, and for a heading that doesn't read at its level. */
export const nameOf = ({ content, kind, calendar }: Unjudged, year: Year = 'always'): string | null =>
  kind === undefined && isLevel(calendar) ? calendarLabel(calendar, content, year) : null

/** How the rows right under `block` say their year. */
export const yearUnder = (block: Unjudged): Year => (nameOf(block) === null ? 'always' : 'never')

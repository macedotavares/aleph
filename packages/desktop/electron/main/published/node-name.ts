// How publishing names a node: in its dialogs, its toasts and Settings' list.
// A year, a month or a day of the Calendar by the label the window shows,
// with its year always ("Thursday, 24 December 2026", "December 2026"),
// because Settings keeps the name and reads it in later years; any other
// node by its text. The signed block keeps the heading's text and says which
// of the three the node is, so that its page names it in the same words.

import type { Database } from 'better-sqlite3'
import { calendarLabel, withoutLinksTo, type CalendarLevel } from '@aleph/shared'
import { calendarDepth } from '../services/rows-clipboard.js'

const LEVELS = ['year', 'month', 'day'] as const

/**
 * Whether node `id`, whose text is `content`, is a year, a month or a day of
 * the Calendar: its text reads as one and it stands at that level. The text
 * is read first, so an ordinary row costs no query.
 */
export function calendarLevelOf(db: Database, id: string, content: string): CalendarLevel | null {
  const at = LEVELS.findIndex((level) => calendarLabel(level, content, 'always') !== null)
  return at !== -1 && calendarDepth(db, id) === at + 1 ? (LEVELS[at] ?? null) : null
}

/** The name of node `id`, whose text is `content`. With no index to place it in, its text. */
export function nodeName(db: Database | undefined, id: string, content: string): string {
  const level = db === undefined ? null : calendarLevelOf(db, id, content)
  const label = level === null ? null : calendarLabel(level, content, 'always')
  return label ?? withoutLinksTo(content, () => true)
}

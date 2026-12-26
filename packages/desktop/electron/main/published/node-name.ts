// How publishing names a node: in its dialogs, its toasts and Settings' list.
// A year, a month or a day of the Calendar by the label the window shows,
// with its year always ("Thursday, 24 December 2026", "December 2026"),
// because Settings keeps the name and reads it in later years; any other
// node by its text. The signed block
// keeps the heading's text: this names the node and changes nothing sent.

import type { Database } from 'better-sqlite3'
import { calendarLabel, withoutLinksTo } from '@aleph/shared'
import { calendarDepth } from '../services/rows-clipboard.js'

const LEVELS = ['year', 'month', 'day'] as const

/** The name of node `id`, whose text is `content`. With no index to place it in, its text. */
export function nodeName(db: Database | undefined, id: string, content: string): string {
  const depth = db === undefined ? null : calendarDepth(db, id)
  const level = depth === null ? undefined : LEVELS[depth - 1]
  const label = level === undefined ? null : calendarLabel(level, content, 'always')
  return label ?? withoutLinksTo(content, () => true)
}

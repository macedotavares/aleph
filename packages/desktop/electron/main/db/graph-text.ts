// What the kept graph reads of a block's text (EA14b,
// docs/plans/ea14-the-graph-at-a-million.md, §1), for the trigger that logs a
// changed text (migration v24): a text whose links, lone mention and date as
// a calendar day read alike before and after is logged for its label alone,
// so a rename's labels rewritten in thousands of linking rows move no edge.

import type { Database } from 'better-sqlite3'
import { calendarIso, calendarLabel, readDayHeading } from '@aleph/shared'
import { extractInlineLinkTargets, isPureMentionBlock } from '../services/graph-links.js'

/** What the graph's rule reads of a text, as one string: equal for two texts it reads alike. */
export function graphText(text: string): string {
  const day = readDayHeading(text)
  return [
    isPureMentionBlock(text) ? 1 : 0,
    day === null ? '' : calendarIso(day),
    calendarLabel('day', text) === null ? 0 : 1,
    ...[...new Set(extractInlineLinkTargets(text))].sort(),
  ].join(' ')
}

export function registerGraphFunctions(db: Database): void {
  db.function('aleph_graph_text', { deterministic: true }, (text: unknown) => graphText(typeof text === 'string' ? text : ''))
}

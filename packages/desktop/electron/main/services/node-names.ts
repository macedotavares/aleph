// Every name a node goes by (docs/plans/other-names.md), for the readers
// that match a node in text: unlinked mentions and their link. The match
// itself is the search rule's (S5, `@aleph/shared`'s search-words.ts).

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { blockLabel } from './code-blocks.js'
import { readNames } from './names.js'

/** Its text as a label reads it, then its other names. An empty text left out. */
export function nodeNames(db: Database, id: string): string[] {
  const row = statement(db, 'SELECT content, kind, aliases FROM blocks WHERE id = ?').get(id) as
    | { content: string; kind: string | null; aliases: string | null }
    | undefined
  if (row === undefined) return []
  const main = blockLabel(row.content, row.kind).trim()
  return [...(main === '' ? [] : [main]), ...readNames(row.aliases)]
}

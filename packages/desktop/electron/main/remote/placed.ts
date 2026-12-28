// Whether the reader put a node in their outline: a row whose whole text is
// the link to it (rule 16 of docs/plans/network.md). Such a node keeps its
// text when its author stops sharing it (rule 18). It is asked only when an
// instance says a node is gone, since it reads through the rows' texts.

import type { Database } from 'better-sqlite3'
import { soleReference, type RemoteReference } from '@aleph/shared'
import { statement } from '../db/statements.js'

export type Placed = (reference: RemoteReference) => boolean

/** Answers for the workspace whose index `db()` is; none is placed with no workspace open. A row in the Trash counts, since it can come back. */
export function placedIn(db: () => Database | null): Placed {
  return ({ author, id }) => {
    const index = db()
    if (index === null) return false
    const texts = statement(index, 'SELECT content FROM blocks WHERE instr(content, ?) > 0', { pluck: true }).all(`/@${author}/${id}`) as string[]
    return texts.some((text) => {
      const named = soleReference(text)
      return named?.author === author && named.id === id
    })
  }
}

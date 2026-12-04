// The functions a search's statements call (`services/search.ts`), on every
// connection that runs one: each that writes the index (`runMigrations`)
// and the search thread's (`search-worker.ts`).

import type { Database } from 'better-sqlite3'
import { foldValueText } from '@aleph/shared'
import { labelFollows, nodeValueLabel } from '../services/value-labels.js'

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export function registerQueryFunctions(db: Database): void {
  // A value's text as a clause compares it (`foldValueText`); NULL stays NULL.
  db.function('aleph_fold', { deterministic: true }, (text: string | number | bigint | Buffer | null | undefined) =>
    text === null || text === undefined ? null : foldValueText(String(text)),
  )
  // A node's name as a value shows it (EA15b part 2): a clause reads a
  // label that follows its node from the node. NULL for a node not there.
  db.function('aleph_value_label', { deterministic: true }, (content: unknown, kind: unknown) => {
    const c = text(content)
    return c === null ? null : nodeValueLabel(c, text(kind))
  })
  // Whether a stored label follows its node: the value table's triggers
  // store it empty (migration v40).
  db.function('aleph_label_follows', { deterministic: true }, (label: unknown, content: unknown, kind: unknown) =>
    labelFollows(text(label) ?? '', text(content), text(kind)) ? 1 : 0,
  )
}

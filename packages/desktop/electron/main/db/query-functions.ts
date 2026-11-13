// The functions a search's statements call (`services/search.ts`), on every
// connection that runs one: each that writes the index (`runMigrations`)
// and the search thread's (`search-worker.ts`).

import type { Database } from 'better-sqlite3'
import { foldValueText } from '@aleph/shared'

export function registerQueryFunctions(db: Database): void {
  // A value's text as a clause compares it (`foldValueText`); NULL stays NULL.
  db.function('aleph_fold', { deterministic: true }, (text: unknown) =>
    text === null || text === undefined ? null : foldValueText(String(text)),
  )
}

// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { blockPropertiesSql, rebuildBlockProperties } from './support.js'

export function v11(db: Database, version: number): void {
  if (version < 11) {
    // Same intent as V10. V10's body did not run on some databases whose
    // version was bumped before it landed, so this repeats it idempotently.
    if (!blockPropertiesSql(db).includes("'trashed'")) rebuildBlockProperties(db)
  }
}

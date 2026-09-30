// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { rebuildBlockProperties } from './support.js'

export function v10(db: Database, version: number): void {
  if (version < 10) rebuildBlockProperties(db)
}

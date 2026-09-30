// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import * as schema from '../schema.js'

export function v07(db: Database, version: number): void {
  if (version < 7) db.exec(schema.V7_MIGRATION)
}

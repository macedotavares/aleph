// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import * as schema from '../schema.js'
import { nowMs } from './support.js'

export function v04(db: Database, version: number): void {
  if (version < 4) {
    db.exec(schema.V4_MIGRATION)
    // Legacy plain-text values lived on block_properties.value; move them into
    // the new per-value table so existing data survives the upgrade.
    const legacy = db
      .prepare("SELECT id, value, created_at FROM block_properties WHERE value != ''")
      .all() as Array<{ id: string; value: string; created_at: number }>
    const now = nowMs()
    const insert = db.prepare(
      'INSERT OR IGNORE INTO block_property_values ' +
        '(id, property_id, value, ref_block_id, position, created_at, updated_at) ' +
        'VALUES (?, ?, ?, NULL, 0, ?, ?)',
    )
    for (const row of legacy) {
      insert.run(randomUUID(), row.id, row.value, row.created_at, now)
    }
  }
}

// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { nowMs, LIBRARY_BLOCK_ID } from './support.js'

export function v06(db: Database, version: number): void {
  if (version < 6) {
    // Give every value without a ref_block_id a backing Library block, so the
    // UI always renders outline items rather than bare pills.
    const orphans = db
      .prepare('SELECT id, value FROM block_property_values WHERE ref_block_id IS NULL')
      .all() as Array<{ id: string; value: string }>
    const now = nowMs()
    const insertBlock = db.prepare(
      'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
    )
    const insertPlacement = db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    const setRef = db.prepare(
      'UPDATE block_property_values SET ref_block_id = ?, updated_at = ? WHERE id = ?',
    )
    for (const row of orphans) {
      const blockId = randomUUID()
      insertBlock.run(blockId, row.value, now, now)
      // Same note as V5: `z<4 hex>` is not a valid fractional-index key.
      insertPlacement.run(randomUUID(), blockId, LIBRARY_BLOCK_ID, `z${blockId.slice(0, 4)}`, now)
      setRef.run(blockId, now, row.id)
    }
  }
}

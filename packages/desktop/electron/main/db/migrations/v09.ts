// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import * as schema from '../schema.js'

export function v09(db: Database, version: number): void {
  if (version < 9) {
    // Remove duplicates older builds could insert, then add the UNIQUE indexes
    // that stop them coming back. Order matters: dependent rows are re-pointed
    // BEFORE their parents are deleted, so ON DELETE CASCADE cannot drop
    // legitimate data.
    db.exec(
      'DELETE FROM placements WHERE rowid NOT IN (' +
        ' SELECT MIN(rowid) FROM placements GROUP BY block_id, parent_id' +
        ');',
    )
    db.exec(
      'DELETE FROM block_properties WHERE id IN (' +
        ' SELECT bp1.id FROM block_properties bp1' +
        ' WHERE bp1.property_id IS NULL' +
        ' AND EXISTS (' +
        '   SELECT 1 FROM block_properties bp2' +
        '   WHERE bp2.block_id = bp1.block_id' +
        '   AND bp2.key = bp1.key' +
        '   AND bp2.property_id IS NOT NULL' +
        ' ));',
    )
    const survivors = db
      .prepare(
        'SELECT block_id, key, id FROM block_properties WHERE rowid IN (' +
          ' SELECT MIN(rowid) FROM block_properties GROUP BY block_id, key)',
      )
      .all() as Array<{ block_id: string; key: string; id: string }>
    const repoint = db.prepare(
      'UPDATE block_property_values SET property_id = ?' +
        ' WHERE property_id IN (' +
        '   SELECT id FROM block_properties' +
        '   WHERE block_id = ? AND key = ? AND id != ?)',
    )
    for (const s of survivors) repoint.run(s.id, s.block_id, s.key, s.id)

    db.exec(
      'DELETE FROM block_properties WHERE rowid NOT IN (' +
        ' SELECT MIN(rowid) FROM block_properties GROUP BY block_id, key);',
    )
    db.exec(
      'DELETE FROM block_property_values WHERE rowid NOT IN (' +
        ' SELECT MIN(rowid) FROM block_property_values GROUP BY property_id, position);',
    )
    db.exec(schema.V9_MIGRATION_INDEXES)
  }
}

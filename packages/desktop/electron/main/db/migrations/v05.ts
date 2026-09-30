// Moved out of `db/migrations.ts` on 2026-09-30, its text unchanged (rule §6:
// one file per migration). `./index.ts` runs it in order.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import * as schema from '../schema.js'
import { nowMs, addColumnIfMissing, PROPERTIES_BLOCK_ID } from './support.js'

export function v05(db: Database, version: number): void {
  if (version < 5) {
    db.exec(schema.V5_MIGRATION)
    addColumnIfMissing(
      db,
      'block_properties',
      'property_id',
      'ALTER TABLE block_properties ADD COLUMN property_id TEXT REFERENCES property_definitions(id);',
    )

    // tag_schemas -> property_definitions + tag_properties.
    const uniqueKeys = (
      db.prepare('SELECT DISTINCT key FROM tag_schemas').all() as Array<{ key: string }>
    ).map(r => r.key)
    const now = nowMs()
    const keyToDefId = new Map<string, string>()

    const insertBlock = db.prepare(
      'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)',
    )
    const insertPlacement = db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    const insertDef = db.prepare(
      "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES (?, 'text', 1, ?, ?)",
    )
    uniqueKeys.forEach((key, i) => {
      const defId = randomUUID()
      insertBlock.run(defId, key, now, now)
      // NOTE: `a${i}` is not a valid fractional-index key for i >= 10 — a10
      // sorts before a2. Ported as-is because rule §6 forbids editing a
      // migration; it only affects databases upgrading through V5.
      insertPlacement.run(randomUUID(), defId, PROPERTIES_BLOCK_ID, `a${i}`, now)
      insertDef.run(defId, now, now)
      keyToDefId.set(key, defId)
    })

    const schemaRows = db
      .prepare('SELECT tag, key, created_at FROM tag_schemas ORDER BY created_at ASC')
      .all() as Array<{ tag: string; key: string; created_at: number }>
    const tagPosition = new Map<string, number>()
    const insertTagProp = db.prepare(
      'INSERT OR IGNORE INTO tag_properties (tag, property_id, position, created_at) VALUES (?, ?, ?, ?)',
    )
    for (const row of schemaRows) {
      const defId = keyToDefId.get(row.key)
      if (defId === undefined) continue
      const pos = tagPosition.get(row.tag) ?? 0
      insertTagProp.run(row.tag, defId, pos, row.created_at)
      tagPosition.set(row.tag, pos + 1)
    }

    const setPropId = db.prepare('UPDATE block_properties SET property_id = ? WHERE key = ?')
    for (const [key, defId] of keyToDefId) setPropId.run(defId, key)
  }
}

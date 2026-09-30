// A tagged block's field rows (docs/plans/t7-tag-inheritance.md, Seeding).
//
// A block carrying a tag has one `block_properties` row per field the tag
// binds, its own and inherited, empty until typed into. Every change that
// can alter which fields a block's tags bind goes through
// `reconcileBlockFields`: a tag applied or taken off, a binding added or
// removed, a tag deleted, a tag's Extends changed, and the load. One rule
// for all of them, so a field another tag of the block still binds stays.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { effectiveFieldIds } from './tag-lineage.js'

/**
 * Bring each block's tag rows in line with what its tags bind:
 *
 * - a field a tag binds and the block has no row for gets an empty one;
 * - a row kept as `'trashed'` from an earlier unbinding comes back, with the
 *   values it kept;
 * - a tag row whose field no tag of the block binds any more goes when it
 *   is empty, and is kept as `'trashed'` when it holds a value, so the table
 *   says it is no longer in the tag's schema.
 *
 * Rows the user added by hand (`'adhoc'`) are left alone. New rows come in
 * the tags' order, inherited fields first, so a block tagged once reads the
 * way its tag's page does.
 */
export function reconcileBlockFields(db: Database, blockIds: Iterable<string>, now: number): void {
  const tagsOf = db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY created_at ASC, rowid ASC').pluck()
  const rowsOf = db.prepare(
    'SELECT id, property_id, source FROM block_properties WHERE block_id = ? AND property_id IS NOT NULL',
  )
  const nameOf = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  // OR IGNORE: a hand-typed row with the field's key and no definition would
  // collide on (block_id, key); it stays as it is.
  const insert = db.prepare(
    'INSERT OR IGNORE INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) ' +
      "VALUES (?, ?, ?, '', 'tag', ?, ?, ?)",
  )
  const setSource = db.prepare('UPDATE block_properties SET source = ?, updated_at = ? WHERE id = ?')
  const hasValue = db.prepare('SELECT 1 FROM block_property_values WHERE property_id = ? LIMIT 1')
  const drop = db.prepare('DELETE FROM block_properties WHERE id = ?')

  const fieldsOfTag = new Map<string, string[]>()
  const fieldsOf = (tag: string): string[] => {
    let ids = fieldsOfTag.get(tag)
    if (ids === undefined) {
      ids = effectiveFieldIds(db, tag)
      fieldsOfTag.set(tag, ids)
    }
    return ids
  }

  for (const blockId of new Set(blockIds)) {
    const bound: string[] = []
    const boundSet = new Set<string>()
    for (const tag of tagsOf.all(blockId) as string[]) {
      for (const pid of fieldsOf(tag)) {
        if (boundSet.has(pid)) continue
        boundSet.add(pid)
        bound.push(pid)
      }
    }
    const rows = rowsOf.all(blockId) as Array<{ id: string; property_id: string; source: string }>
    const rowOf = new Map(rows.map(r => [r.property_id, r]))
    for (const pid of bound) {
      const row = rowOf.get(pid)
      if (row === undefined) {
        insert.run(randomUUID(), blockId, (nameOf.get(pid) as string | undefined) ?? '', pid, now, now)
      } else if (row.source === 'trashed') {
        setSource.run('tag', now, row.id)
      }
    }
    for (const row of rows) {
      if (row.source !== 'tag' || boundSet.has(row.property_id)) continue
      if (hasValue.get(row.id) === undefined) drop.run(row.id)
      else setSource.run('trashed', now, row.id)
    }
  }
}

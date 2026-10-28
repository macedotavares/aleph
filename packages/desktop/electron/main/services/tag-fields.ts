// A tagged block's fields (docs/plans/p3-tag-changes-without-a-row-per-block.md).
//
// A block's fields are derived from its tags as it is read: each tag's
// bindings, its own and inherited. A `block_properties` row is stored only
// when a value is, so binding a field, unbinding one and changing a tag's
// Extends write nothing per block. Until P3 (2026-10-05) every tagged block
// held an empty row per field, and those changes wrote one to every block
// the tag reached.
//
// An empty field's id is computed from the block and the definition
// (`fieldRowId`), and the first value written creates the row under it
// (`ensureFieldRow`). So the id the renderer holds, and every undo step that
// names it, stays valid whether the row exists or not.

import type { Database } from 'better-sqlite3'
import { createHash } from 'node:crypto'
import type { FieldAddress } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { AppError } from './context.js'
import { effectiveFieldIds } from './tag-lineage.js'

/** The namespace of `fieldRowId`'s name-based UUIDs. */
const FIELD_ROW_NAMESPACE = Buffer.from('a1e9d3c4b5f64e7a8b9c0d1e2f3a4b5c', 'hex')

/**
 * The id of `propertyId`'s field on `blockId`: a name-based UUID (version 5),
 * the same on every read, so an empty field keeps its id until its first
 * value stores the row under it.
 */
export function fieldRowId(blockId: string, propertyId: string): string {
  const hash = createHash('sha1').update(FIELD_ROW_NAMESPACE).update(`${blockId}/${propertyId}`).digest()
  hash[6] = (hash[6]! & 0x0f) | 0x50
  hash[8] = (hash[8]! & 0x3f) | 0x80
  const hex = hash.subarray(0, 16).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * The fields `blockId`'s tags give it, in the order it reads them: for each
 * tag in the order the block got them, the tag's effective fields (inherited
 * ones first, farthest ancestor first, then its own in `Fields` order). Each
 * field once.
 */
export function boundFieldIds(db: Database, blockId: string): string[] {
  const tags = tagsInOrder(db, blockId)
  if (tags.length === 1) return effectiveFieldIds(db, tags[0]!)
  return [...fieldsByTag(db, tags).keys()]
}

/**
 * The same fields, in the same order, each with the tag that brings it: the
 * first tag of the block whose effective fields hold it.
 */
export function boundFieldTags(db: Database, blockId: string): Map<string, string> {
  return fieldsByTag(db, tagsInOrder(db, blockId))
}

function tagsInOrder(db: Database, blockId: string): string[] {
  return statement(db, 'SELECT tag FROM block_tags WHERE block_id = ? ORDER BY created_at ASC, rowid ASC', {
    pluck: true,
  }).all(blockId) as string[]
}

function fieldsByTag(db: Database, tags: string[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const tag of tags) {
    for (const pid of effectiveFieldIds(db, tag)) if (!out.has(pid)) out.set(pid, tag)
  }
  return out
}

/** Whether a tag of `blockId` binds `propertyId`, directly or through a tag it extends. */
export function isBoundOn(db: Database, blockId: string, propertyId: string): boolean {
  return boundFieldIds(db, blockId).includes(propertyId)
}

/**
 * The field's stored row, created when it has none yet, and its id. A new
 * row takes the address's id, and the source the read would give it: `tag`
 * when a tag of the block binds the field, `adhoc` otherwise. A field that
 * gets a row is shown, so its hidden mark goes.
 */
export function ensureFieldRow(db: Database, field: FieldAddress, now: number): string {
  if (statement(db, 'SELECT 1 FROM block_properties WHERE id = ?').get(field.id) !== undefined) return field.id
  if (field.propertyId === null) throw AppError.notFound(field.id)
  const rowOf = statement(db, 'SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?', {
    pluck: true,
  })
  const existing = rowOf.get(field.blockId, field.propertyId) as string | undefined
  if (existing !== undefined) return existing
  const name = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(field.propertyId) as
    | string
    | undefined
  if (name === undefined) throw AppError.notFound(field.propertyId)
  const source = isBoundOn(db, field.blockId, field.propertyId) ? 'tag' : 'adhoc'
  // OR IGNORE: another field of the block with the same name holds the key.
  statement(
    db,
    'INSERT OR IGNORE INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) ' +
      "VALUES (?, ?, ?, '', ?, ?, ?, ?)",
  ).run(field.id, field.blockId, name, source, field.propertyId, now, now)
  const id = rowOf.get(field.blockId, field.propertyId) as string | undefined
  if (id === undefined) throw AppError.invalidInput(`Another field on this block is called "${name}".`)
  statement(db, 'DELETE FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').run(
    field.blockId,
    field.propertyId,
  )
  return id
}

/**
 * The stored rows a tag of their block binds. An uncorrelated `IN` reads the
 * recursive view once for the pass; a tag with no live tag block counts by
 * its own bindings, as the read counts it.
 */
const BOUND_ROWS_SQL =
  'SELECT bp.id FROM block_properties bp ' +
  'JOIN block_tags bt ON bt.block_id = bp.block_id ' +
  'JOIN (SELECT tag, property_id FROM effective_tag_properties ' +
  '      UNION SELECT tag, property_id FROM tag_properties) e ' +
  '  ON e.tag = bt.tag AND e.property_id = bp.property_id'

/**
 * Each stored row's source as a load of the file gives it: `tag` when a tag
 * of the block binds its field, `adhoc` otherwise. The read decides a
 * field's source while the session runs, and keeps a row a tag stopped
 * binding as "No tag gives this field any more" (`trashed`) by its stored `tag`; this
 * settles that at the load, after the tags' Extends are in, and at the open
 * that skips the load (`settleFieldSources`). Rows already right are left
 * alone, so the writer's triggers see nothing.
 */
export function settleStoredSources(db: Database, among?: readonly string[]): void {
  // A reload's (EA11): the rows of the blocks it touched.
  const only = among === undefined ? '' : ' AND block_id IN (SELECT value FROM json_each(@among))'
  const params = among === undefined ? {} : { among: JSON.stringify(among) }
  const bound = among === undefined ? BOUND_ROWS_SQL : `${BOUND_ROWS_SQL} WHERE bp.block_id IN (SELECT value FROM json_each(@among))`
  db.prepare(`UPDATE block_properties SET source = 'tag' WHERE source != 'tag'${only} AND id IN (${bound})`).run(params)
  db.prepare(
    `UPDATE block_properties SET source = 'adhoc' WHERE source != 'adhoc'${only} AND id NOT IN (${bound})`,
  ).run(params)
}

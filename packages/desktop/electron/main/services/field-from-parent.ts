// A field filled from the row above (docs/plans/field-from-parent.md): a
// field switched on in its settings (`:FROM_PARENT: t`) that comes to a row
// with a tag, empty, takes the value of the row it stands under, once. A
// #tarefa written under a meeting whose projecto is CardAvantaj starts with
// projecto CardAvantaj; one written on Command Center's page, a node tasks
// name as their projecto, starts with Command Center. A value is never
// overwritten, and a field × took off the row takes nothing. It runs before
// the tag's defaults (FD4), which fill what is still empty.

import { newBlockId } from '@aleph/shared'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, OPTIONS_KIND } from '@aleph/org'
import type { Ctx } from './context.js'
import { nowMs } from './context.js'
import { statement } from '../db/statements.js'
import { addPropertyValue } from './blocks.js'
import { effectiveFieldIds } from './tag-lineage.js'
import { fieldRowId } from './tag-fields.js'
import { stripOrgLinks } from './placements.js'

const PLUCK = { pluck: true }

/** The values `tag` brings to `blockId` from the rows it stands under; their ids. */
export function fillFromParent(ctx: Ctx, blockId: string, tag: string): string[] {
  const { db } = ctx
  const fields = [...new Set(effectiveFieldIds(db, tag))].filter(
    (id) => statement(db, 'SELECT 1 FROM property_definitions WHERE id = ? AND from_parent = 1 AND set_by IS NULL', PLUCK).get(id) !== undefined,
  )
  if (fields.length === 0) return []
  const parents = statement(
    db,
    `SELECT p.parent_id FROM placements p WHERE p.block_id = ? AND p.parent_id IS NOT NULL
       AND p.parent_id NOT IN (?, ?) AND p.parent_id NOT IN (SELECT block_id FROM trash) ORDER BY p.rowid`,
    PLUCK,
  ).all(blockId, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID) as string[]
  const written: string[] = []
  for (const propertyId of fields) {
    if (!empty(ctx, blockId, propertyId)) continue
    for (const parentId of parents) {
      const ids = fillFrom(ctx, blockId, propertyId, parentId)
      if (ids.length === 0) continue
      written.push(...ids)
      break
    }
  }
  return written
}

/** The block's field holds no value and wasn't taken off it. */
function empty(ctx: Ctx, blockId: string, propertyId: string): boolean {
  const { db } = ctx
  const holds = statement(
    db,
    'SELECT 1 FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id WHERE bp.block_id = ? AND bp.property_id = ? LIMIT 1',
  ).get(blockId, propertyId)
  const hidden = statement(db, 'SELECT 1 FROM block_hidden_fields WHERE block_id = ? AND property_id = ?').get(blockId, propertyId)
  return holds === undefined && hidden === undefined
}

/**
 * The parent's values of the field, written into the block's; else the
 * parent itself, when it is a value the field takes. The ids written.
 */
function fillFrom(ctx: Ctx, blockId: string, propertyId: string, parentId: string): string[] {
  const { db } = ctx
  const field = { id: fieldRowId(blockId, propertyId), blockId, propertyId }
  const multi = (statement(db, 'SELECT multi FROM property_definitions WHERE id = ?', PLUCK).get(propertyId) as number) !== 0
  const values = statement(
    db,
    `SELECT v.value AS value, v.ref_block_id AS ref FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id
      WHERE bp.block_id = ? AND bp.property_id = ? ORDER BY v.position`,
  ).all(parentId, propertyId) as Array<{ value: string; ref: string | null }>
  if (values.length > 0) {
    const now = nowMs()
    return (multi ? values : values.slice(0, 1)).map((v) => addPropertyValue(ctx, field, v.value, ownRef(ctx, v.ref, now)).id)
  }
  if (!takes(ctx, propertyId, parentId)) return []
  const name = statement(db, 'SELECT content FROM blocks WHERE id = ?', PLUCK).get(parentId) as string
  return [addPropertyValue(ctx, field, stripOrgLinks(name), parentId).id]
}

/**
 * The node a copied value names: the parent's own when it stands somewhere
 * (an option, a page, a day), so both name one node; a value made in the
 * parent's field, which lives there alone, copied into a block of the
 * row's own, as every value the app makes has.
 */
function ownRef(ctx: Ctx, ref: string | null, now: number): string | null {
  if (ref === null) return null
  const { db } = ctx
  const placed = statement(db, 'SELECT 1 FROM placements WHERE block_id = ? LIMIT 1', PLUCK).get(ref) !== undefined
  if (placed) return ref
  const content = statement(db, 'SELECT content FROM blocks WHERE id = ?', PLUCK).get(ref) as string | undefined
  if (content === undefined) return null
  const id = newBlockId(now)
  statement(db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(id, content, now, now)
  return id
}

/**
 * Whether `nodeId` is a value the field takes: one of its options when its
 * values are fixed, or a node some block's value of the field names already
 * (Command Center, which tasks name as their projecto).
 */
function takes(ctx: Ctx, propertyId: string, nodeId: string): boolean {
  const { db } = ctx
  const option = statement(
    db,
    `SELECT 1 FROM placements o JOIN blocks c ON c.id = o.parent_id
      WHERE o.block_id = ? AND c.kind = ? AND c.id IN (SELECT block_id FROM placements WHERE parent_id = ?) LIMIT 1`,
    PLUCK,
  ).get(nodeId, OPTIONS_KIND, propertyId)
  if (option !== undefined) return true
  return (
    statement(
      db,
      `SELECT 1 FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
        WHERE bp.property_id = ? AND v.ref_block_id = ? AND bp.block_id NOT IN (SELECT block_id FROM trash) LIMIT 1`,
      PLUCK,
    ).get(propertyId, nodeId) !== undefined
  )
}

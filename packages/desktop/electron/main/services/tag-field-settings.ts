// A field's heading and part-of switch per tag that carries it
// (docs/plans/inverse-by-tag.md): a row per field and tag that differ from
// the field's own `inverse_name` and `part_of` (`tag_field_settings`,
// migrations v28, v29), the tag by its name, written to the definition's
// drawer as `:INVERSE_FOR:` and `:PART_OF_FOR:`. A holder answers to the first of its tags, in the order
// it got them, that carries the field and sets it; the field's own setting
// otherwise.

import type { Database } from 'better-sqlite3'
import { TAGS_BLOCK_ID, type TagFieldSetting, type TagFieldSettingPatch } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'

/** Each tag whose Fields hold the field, in their order, with what it sets on it. */
export function getTagFieldSettings(ctx: Ctx, propertyId: string): TagFieldSetting[] {
  const rows = ctx.db
    .prepare(
      `SELECT t.id AS tag_id, tp.tag AS tag, s.inverse_name AS inverse_name, s.part_of AS part_of
         FROM tag_properties tp
         JOIN blocks t ON t.content = tp.tag
         JOIN placements p ON p.block_id = t.id AND p.parent_id = '${TAGS_BLOCK_ID}'
         LEFT JOIN tag_field_settings s ON s.property_id = tp.property_id AND s.tag = tp.tag
        WHERE tp.property_id = ? AND t.id NOT IN (SELECT block_id FROM trash)
        GROUP BY t.id
        ORDER BY min(tp.rowid)`,
    )
    .all(propertyId) as Array<{ tag_id: string; tag: string; inverse_name: string | null; part_of: number | null }>
  return rows.map((r) => ({ tagId: r.tag_id, tag: r.tag, inverseName: r.inverse_name, partOf: r.part_of === null ? null : r.part_of !== 0 }))
}

function own(db: Database, propertyId: string): { inverseName: string | null; partOf: boolean } {
  const def = db.prepare('SELECT inverse_name, part_of FROM property_definitions WHERE id = ?').get(propertyId) as
    | { inverse_name: string | null; part_of: number }
    | undefined
  if (def === undefined) throw AppError.notFound(propertyId)
  return { inverseName: def.inverse_name, partOf: def.part_of !== 0 }
}

/**
 * Set what a tag sets on a field; a setting equal to the field's own goes
 * back to "as the field", so the drawer writes only what differs. Returns
 * what it set before, for an undo.
 */
export function setTagFieldSetting(ctx: Ctx, propertyId: string, tag: string, patch: TagFieldSettingPatch): TagFieldSettingPatch {
  const { db } = ctx
  const field = own(db, propertyId)
  const was = db.prepare('SELECT inverse_name, part_of, position FROM tag_field_settings WHERE property_id = ? AND tag = ?').get(propertyId, tag) as
    | { inverse_name: string | null; part_of: number | null; position: number }
    | undefined
  const before: TagFieldSettingPatch = { inverseName: was?.inverse_name ?? null, partOf: was === undefined || was.part_of === null ? null : was.part_of !== 0 }
  let inverseName = patch.inverseName !== undefined ? patch.inverseName : before.inverseName ?? null
  let partOf = patch.partOf !== undefined ? patch.partOf : before.partOf ?? null
  if (inverseName !== null) inverseName = inverseName.trim()
  // As the field's own: no line of its own.
  if (inverseName !== null && inverseName === (field.inverseName ?? '')) inverseName = null
  if (partOf !== null && partOf === field.partOf) partOf = null
  if (inverseName === null && partOf === null) {
    db.prepare('DELETE FROM tag_field_settings WHERE property_id = ? AND tag = ?').run(propertyId, tag)
  } else {
    const position =
      was?.position ??
      ((db.prepare('SELECT coalesce(max(position), -1) + 1 FROM tag_field_settings WHERE property_id = ?').pluck().get(propertyId) as number) ?? 0)
    db.prepare(
      'INSERT INTO tag_field_settings (property_id, tag, inverse_name, part_of, position) VALUES (?, ?, ?, ?, ?) ' +
        'ON CONFLICT (property_id, tag) DO UPDATE SET inverse_name = excluded.inverse_name, part_of = excluded.part_of',
    ).run(propertyId, tag, inverseName, partOf === null ? null : partOf ? 1 : 0, position)
  }
  // The order the drawer writes them in, which a load numbers them by: the
  // tags with a heading of their own (`:INVERSE_FOR:`), then those with a
  // switch alone (`:PART_OF_FOR:`), each in the order they came.
  const order = db
    .prepare('SELECT tag FROM tag_field_settings WHERE property_id = ? ORDER BY inverse_name IS NULL, position')
    .pluck()
    .all(propertyId) as string[]
  const number = db.prepare('UPDATE tag_field_settings SET position = ? WHERE property_id = ? AND tag = ? AND position IS NOT ?')
  order.forEach((t, i) => number.run(i, propertyId, t, i))
  ctx.requestOrgSync()
  return before
}

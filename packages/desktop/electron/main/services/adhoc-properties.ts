// Turning an ad-hoc key into a property.
//
// An ad-hoc key is a drawer key on a block that no definition's name slugs
// to — typically written in Emacs, or left behind by a definition deleted
// since. It is written back verbatim and has no settings, no picker, no
// place in a tag's Fields. Until 2026-09-24 nothing in the app could turn
// one into a property: the key rendered as inert text.
// docs/plans/tag-property-creation.md, stage S5, flow F5.
//
// The definition is named after the key exactly. On the next save the
// drawer key is written as the definition's slug, so a key like `:Mood:`
// becomes `:mood:` — a one-time diff, pinned by the round-trip test.

import type { PromotedAdhocKey } from '@aleph/shared'
import { PROPERTIES_BLOCK_ID } from '@aleph/org'
import { findOrCreatePropertyDefinition } from './blocks.js'
import { AppError, nowMs, type Ctx } from './context.js'

export function promoteAdhocKey(ctx: Ctx, rawKey: string): PromotedAdhocKey {
  const { db } = ctx
  const key = rawKey.trim()
  if (key === '') throw AppError.invalidInput('An empty key cannot become a property.')
  const rows = db
    .prepare('SELECT id, block_id FROM block_properties WHERE key = ? AND property_id IS NULL')
    .all(key) as Array<{ id: string; block_id: string }>
  if (rows.length === 0) throw AppError.invalidInput(`No ad-hoc key "${key}".`)

  const now = nowMs()
  const existed =
    db
      .prepare(
        'SELECT EXISTS(SELECT 1 FROM property_definitions pd CROSS JOIN blocks b ON b.id = pd.id ' +
          'WHERE b.content = ? AND pd.id NOT IN (SELECT block_id FROM trash))',
      )
      .pluck()
      .get(key) === 1
  // C5: a new property starts as Text; its Type row is one click away.
  const definitionId = findOrCreatePropertyDefinition(db, key, now, 'text')

  const relinkedRowIds: string[] = []
  const movedValues: PromotedAdhocKey['movedValues'] = []
  const rowFor = db.prepare('SELECT id FROM block_properties WHERE block_id = ? AND property_id = ?').pluck()
  const valuesOf = db.prepare(
    'SELECT id, position FROM block_property_values WHERE property_id = ? ORDER BY position',
  )
  const lastPosition = db
    .prepare('SELECT COALESCE(MAX(position), -1) FROM block_property_values WHERE property_id = ?')
    .pluck()
  const moveValue = db.prepare('UPDATE block_property_values SET property_id = ?, position = ? WHERE id = ?')
  const relink = db.prepare('UPDATE block_properties SET property_id = ?, updated_at = ? WHERE id = ?')
  // A field that holds a value is shown (P3): a mark that hid it goes.
  const unhide = db.prepare('DELETE FROM block_hidden_fields WHERE block_id = ? AND property_id = ?')
  for (const row of rows) {
    const existing = rowFor.get(row.block_id, definitionId) as string | undefined
    if (existing === undefined) {
      relink.run(definitionId, now, row.id)
      unhide.run(row.block_id, definitionId)
      relinkedRowIds.push(row.id)
    } else {
      // The block already has a row for this definition: one row per
      // (block, property), so the values join it. The emptied ad-hoc row
      // writes nothing and is gone on the next load.
      // After the row's own values, in their order: positions are unique
      // per row.
      for (const v of valuesOf.all(row.id) as Array<{ id: string; position: number }>) {
        moveValue.run(existing, (lastPosition.get(existing) as number) + 1, v.id)
        movedValues.push({ valueId: v.id, fromRowId: row.id, fromPosition: v.position, toRowId: existing })
      }
    }
  }
  ctx.requestOrgSync()
  const definitionPlacementId =
    (db
      .prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?')
      .pluck()
      .get(definitionId, PROPERTIES_BLOCK_ID) as string | undefined) ?? null
  return { key, definitionId, definitionCreated: !existed, definitionPlacementId, relinkedRowIds, movedValues }
}

/** Put back exactly what `promoteAdhocKey` changed. */
export function unpromoteAdhocKey(ctx: Ctx, receipt: PromotedAdhocKey): void {
  const { db } = ctx
  const now = nowMs()
  const unlink = db.prepare('UPDATE block_properties SET property_id = NULL, updated_at = ? WHERE id = ?')
  for (const id of receipt.relinkedRowIds) unlink.run(now, id)
  const moveValue = db.prepare('UPDATE block_property_values SET property_id = ?, position = ? WHERE id = ?')
  for (const m of receipt.movedValues) moveValue.run(m.fromRowId, m.fromPosition, m.valueId)
  // A definition this created has no reason to outlive it.
  if (receipt.definitionCreated) {
    db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(receipt.definitionId, now)
  }
  ctx.requestOrgSync()
}

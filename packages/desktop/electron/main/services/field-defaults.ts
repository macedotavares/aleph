// A field's default (FD4, docs/plans/fields.md): when a tag is added to a
// block, each field the tag binds (its own and those it inherits) that has
// a default and no value on the block takes the default, as an ordinary
// value from then on. A Date's default is a system variable, copied now
// (docs/plans/system-variables.md): Today the day it is applied, Now the
// moment, Block created the block's own; an option is named by its link;
// anything else is the text. A field set by a variable takes no default.

import { randomUUID } from 'node:crypto'
import { formatDateValue, resolveSystemVariable, systemVariable, type PrimitiveType } from '@aleph/shared'
import type { Ctx } from './context.js'
import { nowMs } from './context.js'
import { statement } from '../db/statements.js'
import { addPropertyValue } from './blocks.js'
import { setDatePropertyValue } from './date-values.js'
import { effectiveFieldIds } from './tag-lineage.js'
import { fieldRowId } from './tag-fields.js'
import { stripOrgLinks } from './placements.js'

/** The node an option default names, `[[id:X][Label]]`, or null for text. */
function optionTarget(raw: string): string | null {
  return /^\[\[id:([^\]]+)\](?:\[[^\]]*\])?\]$/.exec(raw.trim())?.[1] ?? null
}

/** A value block of its own, unplaced, as every value the app makes has. */
function valueBlock(ctx: Ctx, content: string, now: number): string {
  const id = randomUUID()
  statement(ctx.db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(
    id,
    content,
    now,
    now,
  )
  return id
}

/** Writes the defaults `tag` brings to `blockId`; the ids of the values written. */
export function applyFieldDefaults(ctx: Ctx, blockId: string, tag: string): string[] {
  const db = ctx.db
  const now = nowMs()
  const written: string[] = []
  const def = statement(db, 'SELECT type, default_value, set_by FROM property_definitions WHERE id = ?')
  const times = statement(db, 'SELECT created_at, updated_at FROM blocks WHERE id = ?')
  const holds = statement(
    db,
    'SELECT 1 FROM block_properties bp JOIN block_property_values v ON v.property_id = bp.id ' +
      'WHERE bp.block_id = ? AND bp.property_id = ? LIMIT 1',
  )
  const hidden = statement(db, 'SELECT 1 FROM block_hidden_fields WHERE block_id = ? AND property_id = ?')
  for (const propertyId of new Set(effectiveFieldIds(db, tag))) {
    const d = def.get(propertyId) as
      | { type: PrimitiveType; default_value: string | null; set_by: string | null }
      | undefined
    if (d === undefined || d.default_value === null || d.default_value === '' || d.set_by !== null) continue
    if (holds.get(blockId, propertyId) !== undefined || hidden.get(blockId, propertyId) !== undefined) continue
    const field = { id: fieldRowId(blockId, propertyId), blockId, propertyId }
    const raw = d.default_value
    if (d.type === 'date') {
      const variable = systemVariable(raw)
      if (variable === null || !variable.copies || variable.type !== 'date') continue
      const block = times.get(blockId) as { created_at: number; updated_at: number } | undefined
      if (block === undefined) continue
      const date = resolveSystemVariable(variable.id, {
        createdAt: block.created_at,
        updatedAt: block.updated_at,
        now: new Date(now),
      })
      const value = addPropertyValue(ctx, field, '', valueBlock(ctx, '', now))
      setDatePropertyValue(ctx, value.id, formatDateValue(date))
      written.push(value.id)
      continue
    }
    // An option, by its link: the node itself, under its name now.
    const target = optionTarget(raw)
    if (target !== null) {
      const name = statement(db, 'SELECT content FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)', {
        pluck: true,
      }).get(target) as string | undefined
      if (name === undefined) continue
      written.push(addPropertyValue(ctx, field, stripOrgLinks(name), target).id)
      continue
    }
    written.push(addPropertyValue(ctx, field, raw, valueBlock(ctx, raw, now)).id)
  }
  return written
}

// The fields View… offers for a list (V1 review, docs/plans/views.md): those
// that apply to the rows the list shows, its children and, for a search
// node, its results. A field applies to a row its tags bind it to, inherited
// ones included, or that holds a value in it. A list of recipes has no
// reason to offer a meeting's "participantes".

import type { Ctx } from './context.js'
import { searchResultIds } from './search.js'
import { effectiveFieldIds } from './tag-lineage.js'

export async function viewFieldIds(ctx: Ctx, blockId: string): Promise<string[]> {
  const db = ctx.db
  const children = db
    .prepare('SELECT block_id FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash)')
    .pluck()
    .all(blockId) as string[]
  const rows = [...new Set([...children, ...(await searchResultIds(ctx, blockId))])]
  if (rows.length === 0) return []
  const json = JSON.stringify(rows)
  const out = new Set<string>()
  const tags = db
    .prepare('SELECT DISTINCT tag FROM block_tags WHERE block_id IN (SELECT value FROM json_each(?))')
    .pluck()
    .all(json) as string[]
  for (const tag of tags) for (const id of effectiveFieldIds(db, tag)) out.add(id)
  const held = db
    .prepare(
      'SELECT DISTINCT bp.property_id FROM block_properties bp ' +
        'WHERE bp.block_id IN (SELECT value FROM json_each(?)) ' +
        'AND EXISTS (SELECT 1 FROM block_property_values v WHERE v.property_id = bp.id)',
    )
    .pluck()
    .all(json) as string[]
  for (const id of held) out.add(id)
  return [...out]
}

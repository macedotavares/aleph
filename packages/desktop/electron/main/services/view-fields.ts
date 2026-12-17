// The fields View… offers for a list (V1 review, docs/plans/views.md): those
// that apply to the rows the list shows, its children and, for a search
// node, its results. A field applies to a row its tags bind it to, inherited
// ones included, or that holds a value in it. A list of recipes has no
// reason to offer a meeting's "participantes". Picture, under Cards, offers
// the fields holding an image on at least one of those rows
// (docs/plans/page-icons-and-covers.md, part 4).

import type { Ctx } from './context.js'
import { imageInText } from './card-pictures.js'
import { searchResultIds } from './search.js'
import { effectiveFieldIds } from './tag-lineage.js'

/** The rows a list shows: its children and, for a search node, its results. */
async function listRowIds(ctx: Ctx, blockId: string): Promise<string[]> {
  const children = ctx.db
    .prepare('SELECT block_id FROM placements WHERE parent_id = ? AND block_id NOT IN (SELECT block_id FROM trash)')
    .pluck()
    .all(blockId) as string[]
  return [...new Set([...children, ...(await searchResultIds(ctx, blockId))])]
}

export async function viewFieldIds(ctx: Ctx, blockId: string): Promise<string[]> {
  const db = ctx.db
  const rows = await listRowIds(ctx, blockId)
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

/**
 * The live fields holding an image on at least one of the list's rows, in
 * one read: a value that is a file node or a value block whose text is one
 * link to an image, or a value written as that link (`cardPictures`).
 */
export async function viewPictureFieldIds(ctx: Ctx, blockId: string): Promise<string[]> {
  const rows = await listRowIds(ctx, blockId)
  if (rows.length === 0) return []
  const values = ctx.db
    .prepare(
      'SELECT DISTINCT bp.property_id AS property_id, v.value AS value, rb.content AS ref_text FROM block_properties bp ' +
        'JOIN block_property_values v ON v.property_id = bp.id LEFT JOIN blocks rb ON rb.id = v.ref_block_id ' +
        'WHERE bp.block_id IN (SELECT value FROM json_each(?)) AND bp.property_id IS NOT NULL ' +
        'AND bp.property_id NOT IN (SELECT block_id FROM trash) ' +
        "AND (v.value LIKE '[[file:%' OR rb.content LIKE '[[file:%')",
    )
    .all(JSON.stringify(rows)) as Array<{ property_id: string; value: string; ref_text: string | null }>
  const out = new Set<string>()
  for (const v of values) if (imageInText(v.ref_text) !== null || imageInText(v.value) !== null) out.add(v.property_id)
  return [...out]
}

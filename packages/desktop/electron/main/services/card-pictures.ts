// A card's picture (docs/plans/page-icons-and-covers.md, part 4): under
// Cards, each card shows a picture across its top, from the source its
// list's view names (`:CARD_PICTURE:`): the node's cover, the default, or
// the first image in a field (a #person's Photo), or none. Worked out with
// the list's fields, in one statement for the whole list whichever the
// source, so a list's statements stay flat in its card count.

import { TAGS_BLOCK_ID, cardPictureOf, isImageFileName, takesLookFacts, viewLayout, type Block, type BlockView } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { soleFilePath } from './asset-links.js'
import type { Ctx } from './context.js'

/** The image a text holds whole, as one file link: its path, or null. */
export function imageInText(text: string | null): string | null {
  const path = text === null ? null : soleFilePath(text)
  return path !== null && isImageFileName(path) ? path : null
}

/**
 * Each card's picture, by its row's block, under Cards: its node's cover, or
 * the first image among its values in the field the view names. Null under
 * the other layouts and for None; a row with no picture is left out.
 */
export function cardPictures(ctx: Ctx, view: BlockView, rows: ReadonlyArray<{ block: Pick<Block, 'id' | 'content'> }>): Map<string, string> | null {
  if (viewLayout(view) !== 'cards' || rows.length === 0) return null
  const picture = cardPictureOf(view)
  if (picture.source === 'none') return null
  const ids = JSON.stringify(rows.map((r) => r.block.id))
  if (picture.source === 'field') return picture.propertyId === null ? null : fieldPictures(ctx, picture.propertyId, ids)
  return coverPictures(ctx, rows, ids)
}

/**
 * The covers of the rows' nodes. A node that takes no look (a tag, a field,
 * a Calendar node, an image or a video) shows none, whatever its drawer
 * holds: the tags and fields are left out by the statement, the rest by
 * their ids and texts.
 */
function coverPictures(ctx: Ctx, rows: ReadonlyArray<{ block: Pick<Block, 'id' | 'content'> }>, ids: string): Map<string, string> {
  const covers = statement(
    ctx.db,
    'SELECT b.id AS id, b.cover AS cover FROM blocks b WHERE b.id IN (SELECT value FROM json_each(?)) AND b.cover IS NOT NULL ' +
      'AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id AND p.parent_id = ?) ' +
      'AND NOT EXISTS (SELECT 1 FROM property_definitions d WHERE d.id = b.id)',
  ).all(ids, TAGS_BLOCK_ID) as Array<{ id: string; cover: string }>
  const contentOf = new Map(rows.map((r) => [r.block.id, r.block.content]))
  const out = new Map<string, string>()
  for (const { id, cover } of covers) {
    const file = soleFilePath(contentOf.get(id) ?? '')
    if (takesLookFacts({ id, tag: false, definition: false, file })) out.set(id, cover)
  }
  return out
}

/**
 * Each row's first image in the field `propertyId`, in its values' order: a
 * value that is a file node or a value block whose text is one link to an
 * image, or a value written as that link. A field in the trash shows none,
 * as it shows no values (`shownDetails`).
 */
function fieldPictures(ctx: Ctx, propertyId: string, ids: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const r of statement(
    ctx.db,
    'SELECT bp.block_id AS block_id, v.value AS value, rb.content AS ref_text FROM block_properties bp ' +
      'JOIN block_property_values v ON v.property_id = bp.id LEFT JOIN blocks rb ON rb.id = v.ref_block_id ' +
      'WHERE bp.property_id = ? AND bp.block_id IN (SELECT value FROM json_each(?)) AND bp.property_id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY bp.block_id, v.position ASC, v.rowid ASC',
  ).all(propertyId, ids) as Array<{ block_id: string; value: string; ref_text: string | null }>) {
    if (out.has(r.block_id)) continue
    const image = imageInText(r.ref_text) ?? imageInText(r.value)
    if (image !== null) out.set(r.block_id, image)
  }
  return out
}

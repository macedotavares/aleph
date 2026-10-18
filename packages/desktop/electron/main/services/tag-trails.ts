// The workspace's trail tag (TR1, docs/plans/trails.md).
//
// Settings › Trails picks one tag, or none, that every trail takes: the
// trails there are when it is chosen, and every trail made after, by "Turn
// into trail" or later kept from a walk (your answers, 2026-10-07). It is
// kept in `tag_trails` by the tag block's id and written to that tag's
// drawer as `:TRAILS: on`, so the file carries it. One at most: a file with
// the key on several tags (an edit outside Aleph) reads as the first under
// Tags, and the next choice clears the rest. The renderer tags the trails
// there are, each of `trailsWithoutTag`, through the recorded `addTag`, so
// one undo takes the choice and the tags back. Choosing another tag, or
// none, takes the old one from no trail. A tag that extends it doesn't
// stand in for it.

import { FIELDS_KIND, TAGS_BLOCK_ID, TEMPLATE_KIND } from '@aleph/org'
import { TRAIL_KIND, type TrailTag } from '@aleph/shared'
import { isSchemaBlock } from './schema-blocks.js'
import type { Ctx } from './context.js'
import { assertTag, getMarkedTag, setMarkedTag } from './tag-marks.js'

/** The trail tag, or null: the first live tag under Tags with the key. */
export function getTrailTag(ctx: Ctx): TrailTag | null {
  return getMarkedTag(ctx, 'tag_trails')
}

/** Choose the trail tag, or none. Every other tag loses the key. */
export function setTrailTag(ctx: Ctx, tagId: string | null): void {
  setMarkedTag(ctx, 'tag_trails', tagId)
}

/**
 * The live trails that don't carry the tag, in the order they were made:
 * what choosing it tags. A trail in the schema (a tag's Template holds one)
 * is configuration, and takes none.
 */
export function trailsWithoutTag(ctx: Ctx, tagId: string): string[] {
  assertTag(ctx, tagId)
  const tag = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(tagId) as string
  const ids = ctx.db
    .prepare(
      'SELECT b.id FROM blocks b WHERE b.kind = ? AND b.id NOT IN (SELECT block_id FROM trash) ' +
        'AND NOT EXISTS (SELECT 1 FROM block_tags t WHERE t.block_id = b.id AND t.tag = ?) ' +
        'ORDER BY b.created_at, b.id',
    )
    .pluck()
    .all(TRAIL_KIND, tag) as string[]
  return ids.filter(id => !isSchemaBlock(ctx.db, id) && !underSchema(ctx, id))
}

/** Whether a block sits inside a tag's or a property's page, through any of its places. */
function underSchema(ctx: Ctx, blockId: string): boolean {
  return ctx.db
    .prepare(
      'WITH RECURSIVE up(id) AS (SELECT parent_id FROM placements WHERE block_id = ? ' +
        'UNION SELECT p.parent_id FROM placements p JOIN up ON p.block_id = up.id WHERE p.parent_id IS NOT NULL) ' +
        'SELECT EXISTS(SELECT 1 FROM up JOIN blocks b ON b.id = up.id WHERE b.kind IN (?, ?) OR up.id = ?)',
    )
    .pluck()
    .get(blockId, TEMPLATE_KIND, FIELDS_KIND, TAGS_BLOCK_ID) === 1
}

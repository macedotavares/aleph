// A tag that joins every new trail (docs/plans/trails.md, TR1).
//
// A tag's settings carry `New trails · Add`, kept in `tag_trails` by the tag
// block's id and written to its drawer as `:TRAILS: on`. "Turn into trail",
// and later Keep (TR3), give a new trail every tag set this way, and turning
// the setting on gives it to the trails there are (your answer, 2026-10-07):
// the renderer adds it to each of `trailsWithoutTag`, recorded, so one undo
// takes it off them. Turning it off takes it from none. A tag that extends
// one set this way doesn't inherit the setting.

import { FIELDS_KIND, TAGS_BLOCK_ID, TEMPLATE_KIND } from '@aleph/org'
import { TRAIL_KIND } from '@aleph/shared'
import { isSchemaBlock } from './schema-blocks.js'
import { AppError, nowMs, type Ctx } from './context.js'

function assertTag(ctx: Ctx, tagId: string): void {
  const isTag = ctx.db
    .prepare('SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)')
    .pluck()
    .get(tagId, TAGS_BLOCK_ID) as number
  if (isTag !== 1) throw AppError.notFound(tagId)
}

/** Whether the tag joins every new trail. */
export function getTagTrails(ctx: Ctx, tagId: string): boolean {
  return ctx.db.prepare('SELECT EXISTS(SELECT 1 FROM tag_trails WHERE tag_id = ?)').pluck().get(tagId) === 1
}

/** Set whether the tag joins every new trail. */
export function setTagTrails(ctx: Ctx, tagId: string, on: boolean): void {
  assertTag(ctx, tagId)
  ctx.db.transaction(() => {
    if (on) ctx.db.prepare('INSERT OR IGNORE INTO tag_trails (tag_id) VALUES (?)').run(tagId)
    else ctx.db.prepare('DELETE FROM tag_trails WHERE tag_id = ?').run(tagId)
    ctx.db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(nowMs(), tagId)
  })()
  ctx.requestOrgSync()
}

/**
 * The names of the live tags that join every new trail, in their order under
 * Tags. A trashed tag keeps its row for undo and gives nothing meanwhile.
 */
export function listTrailTags(ctx: Ctx): string[] {
  return ctx.db
    .prepare(
      'SELECT b.content FROM tag_trails t JOIN blocks b ON b.id = t.tag_id ' +
        'JOIN placements p ON p.block_id = t.tag_id ' +
        "WHERE p.parent_id = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash) " +
        'ORDER BY p.position ASC',
    )
    .pluck()
    .all(TAGS_BLOCK_ID) as string[]
}

/**
 * The live trails that don't carry the tag, in the order they were made:
 * what turning its New trails setting on tags. A trail in the schema (a
 * tag's Template holds one) is configuration, and takes none.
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

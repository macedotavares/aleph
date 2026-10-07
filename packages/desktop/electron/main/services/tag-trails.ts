// A tag that joins every new trail (docs/plans/trails.md, TR1).
//
// A tag's settings carry `New trails · Add`, kept in `tag_trails` by the tag
// block's id and written to its drawer as `:TRAILS: on`. "Turn into trail",
// and later Keep (TR3), give a new trail every tag set this way. A tag that
// extends one set this way doesn't inherit the setting.

import { TAGS_BLOCK_ID } from '@aleph/org'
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

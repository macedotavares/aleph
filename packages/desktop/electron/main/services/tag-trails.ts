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
import { AppError, nowMs, type Ctx } from './context.js'

function assertTag(ctx: Ctx, tagId: string): void {
  const isTag = ctx.db
    .prepare('SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)')
    .pluck()
    .get(tagId, TAGS_BLOCK_ID) as number
  if (isTag !== 1) throw AppError.notFound(tagId)
}

/** The trail tag, or null: the first live tag under Tags with the key. */
export function getTrailTag(ctx: Ctx): TrailTag | null {
  const row = ctx.db
    .prepare(
      'SELECT b.id AS tagId, b.content AS name FROM tag_trails t JOIN blocks b ON b.id = t.tag_id ' +
        'JOIN placements p ON p.block_id = t.tag_id ' +
        "WHERE p.parent_id = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash) " +
        'ORDER BY p.position ASC LIMIT 1',
    )
    .get(TAGS_BLOCK_ID) as TrailTag | undefined
  return row ?? null
}

/** Choose the trail tag, or none. Every other tag loses the key. */
export function setTrailTag(ctx: Ctx, tagId: string | null): void {
  if (tagId !== null) assertTag(ctx, tagId)
  const had = ctx.db.prepare('SELECT tag_id FROM tag_trails').pluck().all() as string[]
  const after = tagId === null ? [] : [tagId]
  if (had.length === after.length && had.every(id => after.includes(id))) return
  const now = nowMs()
  ctx.db.transaction(() => {
    ctx.db.prepare('DELETE FROM tag_trails').run()
    if (tagId !== null) ctx.db.prepare('INSERT INTO tag_trails (tag_id) VALUES (?)').run(tagId)
    // Each tag whose drawer gains or loses the key is edited.
    const touch = ctx.db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?')
    for (const id of new Set([...had, ...after])) touch.run(now, id)
  })()
  ctx.requestOrgSync()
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

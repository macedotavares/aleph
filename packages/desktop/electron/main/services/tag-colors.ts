// Tag colours (docs/plans/tag-colours.md).
//
// Every tag has one of twelve colours, kept in `tag_colors` by the tag
// block's id and written to the tag's drawer as `:COLOR:`. This file holds
// the assignment, the read the renderer paints from, and the one write the
// picker makes. Assignment runs at the write sites where a tag comes to
// exist (the loader, `addTag`, a blank Tags row being named, a restore),
// all of which already request a sync. A read never writes.

import type { Database } from 'better-sqlite3'
import { TAGS_BLOCK_ID } from '@aleph/org'
import { TAG_COLOR_NAMES, isTagColorName, type TagColor, type TagColorName, type TaggedBlock } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'

/**
 * The live tag blocks in placement order under Tags, each with its colour
 * when it has one. Live: placed directly under Tags, absent from `trash`,
 * with a name. A blank row is a tag the user has not typed yet, and a
 * trashed one keeps its row for undo and counts for nothing meanwhile.
 */
const LIVE_TAGS_SQL =
  'SELECT b.id AS id, b.content AS name, c.color AS color FROM placements p ' +
  'JOIN blocks b ON b.id = p.block_id ' +
  'LEFT JOIN tag_colors c ON c.tag_id = b.id ' +
  "WHERE p.parent_id = ? AND b.content != '' " +
  'AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position ASC'

interface LiveTag {
  id: string
  name: string
  color: TagColorName | null
}

function liveTags(db: Database): LiveTag[] {
  return (
    db.prepare(LIVE_TAGS_SQL).all(TAGS_BLOCK_ID) as Array<{ id: string; name: string; color: string | null }>
  ).map(r => ({ id: r.id, name: r.name, color: isTagColorName(r.color) ? r.color : null }))
}

/**
 * Give every live tag without a colour one, and return how many were given.
 *
 * The walk is the tags' placement order under Tags: file order, what the
 * loader numbers from and the writer emits in, and where
 * `findOrCreateTagBlock` appends. `:CREATED:` has minute precision and
 * ties, so creation time is not the order. The cursor is the last colour
 * seen, read or assigned. A tag without one takes the least-used colour
 * among the live tags, ties broken by walking the palette from the entry
 * after the cursor. So the first twelve tags are all distinct, the
 * thirteenth repeats the least-used hue, and the result is deterministic
 * from the file alone. Each assignment is written to the tag, so it never
 * shifts afterwards: deleting a tag changes no other tag's colour.
 */
export function ensureTagColors(db: Database): number {
  const tags = liveTags(db)
  const counts = new Map<TagColorName, number>(TAG_COLOR_NAMES.map(n => [n, 0]))
  for (const t of tags) {
    if (t.color !== null) counts.set(t.color, counts.get(t.color)! + 1)
  }
  const insert = db.prepare('INSERT OR REPLACE INTO tag_colors (tag_id, color) VALUES (?, ?)')
  // Before the first tag the cursor sits before the palette, so the first
  // assignment with nothing used is the first name.
  let cursor = -1
  let assigned = 0
  for (const t of tags) {
    if (t.color === null) {
      let pick: TagColorName = TAG_COLOR_NAMES[0]
      let fewest = Number.POSITIVE_INFINITY
      for (let step = 1; step <= TAG_COLOR_NAMES.length; step++) {
        const name = TAG_COLOR_NAMES[(cursor + step) % TAG_COLOR_NAMES.length]!
        const used = counts.get(name)!
        if (used < fewest) {
          fewest = used
          pick = name
        }
      }
      insert.run(t.id, pick)
      counts.set(pick, fewest + 1)
      t.color = pick
      assigned += 1
    }
    cursor = TAG_COLOR_NAMES.indexOf(t.color)
  }
  return assigned
}

/** Every live tag's colour, by name and id, in placement order. A pure read. */
export function listTagColors(ctx: Ctx): TagColor[] {
  const out: TagColor[] = []
  for (const t of liveTags(ctx.db)) {
    if (t.color !== null) out.push({ tagId: t.id, tag: t.name, color: t.color })
  }
  return out
}

/**
 * Every live block that carries a tag, with its tags: a link to one takes
 * their colour, as its bullet does (docs/plans/clones-pills-links.md).
 */
export function listTaggedBlocks(ctx: Ctx): TaggedBlock[] {
  const rows = ctx.db
    .prepare(
      `SELECT block_id, tag FROM block_tags
        WHERE block_id NOT IN (SELECT block_id FROM trash)
        ORDER BY block_id, created_at, rowid`,
    )
    .all() as Array<{ block_id: string; tag: string }>
  const out: TaggedBlock[] = []
  for (const { block_id, tag } of rows) {
    const last = out[out.length - 1]
    if (last !== undefined && last.blockId === block_id) last.tags.push(tag)
    else out.push({ blockId: block_id, tags: [tag] })
  }
  return out
}

/** The picker's write: one of the twelve names onto a tag block. */
export function setTagColor(ctx: Ctx, tagId: string, color: string): void {
  if (!isTagColorName(color)) throw AppError.invalidInput(`not a tag colour: ${color}`)
  const isTag =
    (ctx.db
      .prepare('SELECT EXISTS(SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)')
      .pluck()
      .get(tagId, TAGS_BLOCK_ID) as number | undefined) ?? 0
  if (isTag === 0) throw AppError.notFound(tagId)
  ctx.db.prepare('INSERT OR REPLACE INTO tag_colors (tag_id, color) VALUES (?, ?)').run(tagId, color)
  ctx.requestOrgSync()
}

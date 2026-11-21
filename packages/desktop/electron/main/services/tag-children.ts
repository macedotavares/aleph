// A tag's default tag for children (TASKS.md, Properties & tags, your
// answers of 2026-10-16 and 18): a row made under a block that carries the
// tag takes the other one as it's made. Rows made by Enter and the + row,
// and rows pasted or captured under the block, take it; a row Tabbed,
// moved or cloned there doesn't, and neither do the rows already there
// when it's set, nor a row further down than a direct child. A tag that
// extends one with the setting doesn't take it on: the setting is the
// tag's own.
//
// Kept in `tag_children` by the tags' blocks, and written to the tag's
// drawer as `:CHILDREN: name`, after `:EXTENDS:`.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { newBlockId } from '@aleph/shared'
import { TAGS_BLOCK_ID } from '@aleph/org'
import type { NamedTag } from '@aleph/shared'
import { addTag } from './blocks.js'
import type { Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { positionAfterLast } from './positions.js'
import { assertTag } from './tag-marks.js'

/** A tag block's `:CHILDREN:` as the file names it, for the load. */
export interface PendingChildren {
  tagId: string
  name: string
}

/**
 * The load's pass: each tag's child tag by the name the file gives, its
 * block made under Tags when no tag has the name yet, as `:EXTENDS:` makes
 * one.
 */
export function loadTagChildren(db: Database, pending: PendingChildren[], now: number): void {
  if (pending.length === 0) return
  const tagIdByName = new Map(
    (
      db
        .prepare(
          'SELECT b.id AS id, b.content AS name FROM placements p JOIN blocks b ON b.id = p.block_id ' +
            // A tag in the trash is no tag's child: the writer leaves it out (EA4).
            "WHERE p.parent_id = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash)",
        )
        .all(TAGS_BLOCK_ID) as Array<{ id: string; name: string }>
    ).map(r => [r.name, r.id]),
  )
  const insertBlock = db.prepare('INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)')
  const insertPlacement = db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)')
  const insert = db.prepare('INSERT OR REPLACE INTO tag_children (tag_id, child_id) VALUES (?, ?)')
  for (const { tagId, name } of pending) {
    let childId = tagIdByName.get(name)
    if (childId === undefined) {
      childId = newBlockId(now)
      insertBlock.run(childId, name, now, now)
      insertPlacement.run(randomUUID(), childId, TAGS_BLOCK_ID, positionAfterLast(db, TAGS_BLOCK_ID), now)
      tagIdByName.set(name, childId)
    }
    insert.run(tagId, childId)
  }
}

/** The tag a tag's blocks' new children take, or null. */
export function getTagChildTag(ctx: Ctx, tagId: string): NamedTag | null {
  const row = ctx.db
    .prepare(
      'SELECT b.id AS tagId, b.content AS name FROM tag_children c JOIN blocks b ON b.id = c.child_id ' +
        "WHERE c.tag_id = ? AND b.content != '' AND b.id NOT IN (SELECT block_id FROM trash)",
    )
    .get(tagId) as NamedTag | undefined
  return row ?? null
}

/** Set the tag a tag's blocks' new children take, or none. The rows already there keep their tags. */
export function setTagChildTag(ctx: Ctx, tagId: string, childId: string | null): void {
  assertTag(ctx, tagId)
  if (childId !== null) assertTag(ctx, childId)
  const had = ctx.db.prepare('SELECT child_id FROM tag_children WHERE tag_id = ?').pluck().get(tagId) as string | undefined
  if ((had ?? null) === childId) return
  ctx.db.transaction(() => {
    if (childId === null) ctx.db.prepare('DELETE FROM tag_children WHERE tag_id = ?').run(tagId)
    else ctx.db.prepare('INSERT OR REPLACE INTO tag_children (tag_id, child_id) VALUES (?, ?)').run(tagId, childId)
    // The tag's drawer gains or loses the key.
    ctx.db.prepare('UPDATE blocks SET updated_at = ? WHERE id = ?').run(Date.now(), tagId)
  })()
  ctx.requestOrgSync()
}

/** The tags a row made under `parentId` takes: each of the parent's tags' child tag, once. */
export function childTagsUnder(ctx: Ctx, parentId: string): string[] {
  return statement(
    ctx.db,
    'SELECT DISTINCT child.content FROM block_tags bt ' +
      'JOIN placements tp ON tp.parent_id = ? ' +
      'JOIN blocks tb ON tb.id = tp.block_id AND tb.content = bt.tag ' +
      'JOIN tag_children c ON c.tag_id = tb.id ' +
      'JOIN blocks child ON child.id = c.child_id ' +
      "WHERE bt.block_id = ? AND child.content != '' " +
      'AND tb.id NOT IN (SELECT block_id FROM trash) AND child.id NOT IN (SELECT block_id FROM trash) ' +
      'ORDER BY bt.created_at, child.content',
    { pluck: true },
  ).all(TAGS_BLOCK_ID, parentId) as string[]
}

/** A row just made under `parentId` takes its child tags; returns the tags it took. */
export function applyChildTags(ctx: Ctx, parentId: string | null, blockId: string): string[] {
  if (parentId === null) return []
  const tags = childTagsUnder(ctx, parentId)
  for (const tag of tags) addTag(ctx, blockId, tag)
  return tags
}

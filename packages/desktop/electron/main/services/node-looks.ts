// A node's look (docs/plans/page-icons-and-covers.md): its icon, the emoji
// drawn before its name, and its cover, the picture across its page's top,
// a file in the workspace's `assets/`. Kept on the block's row and written
// to its drawer as `:ICON:` and `:COVER:`. A tag, a field's definition, the
// anchors that hold them, a Calendar node (the Calendar, a year, a month, a
// day) and an image or video node take neither: the setters refuse them,
// and a look written on one by hand is kept in the file and drawn nowhere.

import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, dateOfId, figureKindOf, parseNodeIcon, yearOfId, type NodeCover } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { soleFilePath } from './asset-links.js'
import { AppError, nowMs, type Ctx } from './context.js'

/** A node's icon and cover, each absent when unset. */
interface NodeLook {
  icon?: string
  cover?: NodeCover
}

/** A cover's path: one file directly in `assets/`, never outside it. */
const COVER_PATH = /^assets\/(?!\.\.?$)[^/\\]+$/u

/** Whether `id` names a node that takes an icon and a cover. */
export function takesLook(db: Database, id: string): boolean {
  if (id === DAYS_BLOCK_ID || id === TAGS_BLOCK_ID || id === PROPERTIES_BLOCK_ID) return false
  if (yearOfId(id) !== null || dateOfId(id) !== null) return false
  if (statement(db, 'SELECT 1 FROM property_definitions WHERE id = ?').get(id) !== undefined) return false
  if (statement(db, 'SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(id, TAGS_BLOCK_ID) !== undefined) return false
  const content = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string | undefined
  if (content === undefined) return false
  const file = soleFilePath(content)
  const figure = file === null ? null : figureKindOf(file)
  return figure !== 'image' && figure !== 'video'
}

/** The look a node shows: none on a node that takes none, whatever its drawer holds. */
export function nodeLookOf(db: Database, id: string): NodeLook {
  const row = statement(db, 'SELECT icon, cover FROM blocks WHERE id = ?').get(id) as { icon: string | null; cover: string | null } | undefined
  if (row === undefined || (row.icon === null && row.cover === null) || !takesLook(db, id)) return {}
  return { ...(row.icon === null ? {} : { icon: row.icon }), ...(row.cover === null ? {} : { cover: { path: row.cover } }) }
}

/** The node behind `id`, refused when it takes no look. */
function lookingNode(db: Database, id: string): void {
  if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) === undefined) throw AppError.notFound(id)
  if (!takesLook(db, id)) throw AppError.invalidInput('a tag, a field, a Calendar node and an image or video take no icon or cover')
}

/** Sets a node's icon to `icon`, one emoji, or takes it away with null. */
export function setNodeIcon(ctx: Ctx, id: string, icon: string | null): void {
  const db = ctx.db
  lookingNode(db, id)
  const value = parseNodeIcon(icon)
  if (icon !== null && value === null) throw AppError.invalidInput('an icon is an emoji')
  if (value !== null && /\s/u.test(value)) throw AppError.invalidInput('an icon is one emoji')
  statement(db, 'UPDATE blocks SET icon = ?, updated_at = ? WHERE id = ?').run(value, nowMs(), id)
  ctx.requestOrgSync()
}

/** Sets a node's cover to the picture at `path` in `assets/`, or takes it away with null. */
export function setNodeCover(ctx: Ctx, id: string, path: string | null): void {
  const db = ctx.db
  lookingNode(db, id)
  if (path !== null && (!COVER_PATH.test(path) || figureKindOf(path) !== 'image')) throw AppError.invalidInput('a cover is a picture in assets/')
  statement(db, 'UPDATE blocks SET cover = ?, updated_at = ? WHERE id = ?').run(path, nowMs(), id)
  ctx.requestOrgSync()
}

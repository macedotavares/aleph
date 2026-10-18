// The links that name an attachment, when its file is renamed
// (docs/plans/clones-pills-links.md, the image page). A file is named by
// `[[file:assets/NAME][LABEL]]` in any block's text and in a value's literal
// line, and the same file can be named from several places: a copied chip,
// an image row and the text around it. A rename moves every one, so none is
// left naming a file that is gone.

import { basename } from 'node:path'
import { escapeOrgLabel, unescapeOrgLabel, type FileNode, type RelinkedText } from '@aleph/shared'
import { nowMs, type Ctx } from './context.js'
import { rewriteMentionLabels } from './labels.js'

/** A whole text that is one `[[file:…]]` link: its path and label. */
const SOLE_FILE_LINK = /^\[\[file:([^\]]+)\]\[((?:[^\]]|\]\u200B)*)\]\]$/

/** The path of the file a file node holds (its whole text one file link), or null. */
export function soleFilePath(content: string): string | null {
  return SOLE_FILE_LINK.exec(content.trim())?.[1] ?? null
}

/**
 * Every live file node: a block whose whole text is one file link, with no
 * kind of its own. What the renderer draws a mention of as a chip.
 */
export function listFileNodes(ctx: Ctx): FileNode[] {
  const rows = ctx.db
    .prepare(
      `SELECT id, content FROM blocks
        WHERE kind IS NULL AND instr(content, '[[file:') > 0
          AND id NOT IN (SELECT block_id FROM trash)`,
    )
    .all() as Array<{ id: string; content: string }>
  const out: FileNode[] = []
  for (const { id, content } of rows) {
    const m = SOLE_FILE_LINK.exec(content.trim())
    if (m !== null) out.push({ id, path: m[1]!, label: unescapeOrgLabel(m[2]!) })
  }
  return out
}

/**
 * The file node a row holding the file at `path` alone stands for: the
 * oldest live one, the row itself left out. A copied chip pasted alone on a
 * row joins it on blur, as a mention does (docs/plans/clones-pills-links.md,
 * Miguel's word of 2026-10-06: "do what I mean"). Null when no other node
 * holds the file.
 */
export function fileNodeFor(ctx: Ctx, path: string, exceptId: string): string | null {
  const rows = ctx.db
    .prepare(
      `SELECT id, content FROM blocks
        WHERE kind IS NULL AND id != ? AND instr(content, ?) > 0
          AND id NOT IN (SELECT block_id FROM trash)
        ORDER BY created_at, rowid`,
    )
    .all(exceptId, `[[file:${path}][`) as Array<{ id: string; content: string }>
  for (const { id, content } of rows) {
    const m = SOLE_FILE_LINK.exec(content.trim())
    if (m !== null && m[1] === path) return id
  }
  return null
}

/**
 * Every link to `from` names `to`; a label that said the old file name says
 * the new one, and any other label stays. Trashed blocks too, so a restore
 * brings back a working image. A resized width follows its file. Returns the
 * block texts it changed.
 */
export function relinkAsset(ctx: Ctx, from: string, to: string): RelinkedText[] {
  if (from === to) return []
  const { db } = ctx
  const now = nowMs()
  const named = `[[file:${from}][${escapeOrgLabel(basename(from))}]]`
  const renamed = `[[file:${to}][${escapeOrgLabel(basename(to))}]]`
  const head = `[[file:${from}][`
  const rewrite = (text: string) => text.split(named).join(renamed).split(head).join(`[[file:${to}][`)
  // By block, the last text each one took.
  const touched = new Map<string, string>()
  db.transaction(() => {
    const blocks = db.prepare('SELECT id, content FROM blocks WHERE instr(content, ?) > 0').all(head) as Array<{
      id: string
      content: string
    }>
    const updateBlock = db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?')
    const fileNodes: string[] = []
    for (const { id, content } of blocks) {
      const next = rewrite(content)
      updateBlock.run(next, now, id)
      touched.set(id, next)
      if (SOLE_FILE_LINK.test(next.trim())) fileNodes.push(id)
    }
    // A file node's name is its file's: the mentions that said the old name
    // say the new one.
    for (const id of fileNodes) {
      for (const t of rewriteMentionLabels(db, id, basename(from), basename(to), now)) touched.set(t.id, t.after)
    }
    const values = db.prepare('SELECT id, value FROM block_property_values WHERE instr(value, ?) > 0').all(head) as Array<{
      id: string
      value: string
    }>
    const updateValue = db.prepare('UPDATE block_property_values SET value = ?, updated_at = ? WHERE id = ?')
    for (const { id, value } of values) updateValue.run(rewrite(value), now, id)
    db.prepare('UPDATE asset_widths SET path = ? WHERE path = ?').run(to, from)
  })()
  ctx.requestOrgSync()
  return [...touched].map(([id, content]) => ({ id, content }))
}

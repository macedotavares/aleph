// How a link's label follows its target (docs/plans/other-names.md).
//
// A mention is `[[id:X][label]]` and a value carries its label on its drawer
// line. Nothing records whether a label follows the node: a label equal to
// the node's main name follows renames of it, a label equal to one of its
// other names follows edits of that name, and any other is the user's own.
//
// A rename relabels once, when the edit ends. The editor saves every 300 ms
// while you type, and relabelling at each save walked the rename through
// every state the typing passed: "marta" to "Marta Pereira" passes through
// "Marta", and a mention labelled "Marta" by hand, or an other name "Marta",
// followed from there on. So a typing save defers the labels
// (`deferLabels`), and `settleLabels` relabels from the text the block had
// before the first deferred save to the text it has now.

import type { Database } from 'better-sqlite3'
import { CODE_KIND, codeTitle, formatOrgLink } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { blockLabel, notCode } from './code-blocks.js'
import { nowMs, type Ctx } from './context.js'
import { namesColumn, readNames } from './names.js'
import { stripOrgLinks } from './placements.js'

/**
 * Every `[[id:<id>][from]]` in another block's text, as `[[id:<id>][to]]`.
 * A link with any other label is left alone: the match misses it.
 */
export function rewriteMentionLabels(db: Database, id: string, from: string, to: string, now: number): string[] {
  if (from === '' || from === to) return []
  const oldPattern = formatOrgLink(id, from)
  const newPattern = formatOrgLink(id, to)
  // A link written before labels were escaped reads the same unless its
  // label ends in `]` or holds `]]`; that form is renamed too, and comes
  // out escaped.
  const legacyPattern = `[[id:${id}][${from}]]`
  // The full-text index narrows to the blocks holding the id; the `includes`
  // below to the ones holding the label.
  const candidates = statement(
    db,
    `SELECT b.id, b.content FROM blocks b
      WHERE b.rowid IN (SELECT rowid FROM blocks_fts WHERE blocks_fts MATCH ?)
        AND b.id NOT IN (SELECT block_id FROM trash)
        AND ${notCode('b')}
        AND b.id != ?`,
  ).all(`"${id}"`, id) as Array<{ id: string; content: string }>
  const update = statement(db, 'UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?')
  const touched: string[] = []
  for (const candidate of candidates) {
    if (!candidate.content.includes(oldPattern) && !candidate.content.includes(legacyPattern)) continue
    const updated = candidate.content.split(oldPattern).join(newPattern).split(legacyPattern).join(newPattern)
    update.run(updated, now, candidate.id)
    touched.push(candidate.id)
  }
  return touched
}

/**
 * The values pointing at `id` labelled `from` take `to`. With `orEmpty`, an
 * empty label too: it is the label a value is made with before its first
 * key, never a custom one.
 */
export function rewriteValueLabels(db: Database, id: string, from: string, to: string, now: number, orEmpty: boolean): void {
  if (from === to) return
  statement(
    db,
    `UPDATE block_property_values SET value = ?, updated_at = ?
      WHERE ref_block_id = ? AND (value = ?${orEmpty ? " OR value = ''" : ''})`,
  ).run(to, now, id, from)
}

/**
 * The block's main name went from `fromContent` to `toContent`: the labels
 * that followed it follow. Another name the main name now equals is
 * dropped, and its labels follow the main name from here on.
 */
export function relabelRename(db: Database, id: string, fromContent: string, toContent: string, kind: string | null, now: number): void {
  if (fromContent === toContent) return
  const isCode = kind === CODE_KIND
  // A value's label is the target's plain text, a code block's its title.
  const valueFrom = isCode ? codeTitle(fromContent) : stripOrgLinks(fromContent)
  const valueTo = isCode ? codeTitle(toContent) : stripOrgLinks(toContent)
  rewriteValueLabels(db, id, valueFrom, valueTo, now, true)
  if (fromContent !== '') rewriteMentionLabels(db, id, blockLabel(fromContent, kind), blockLabel(toContent, kind), now)
  const main = blockLabel(toContent, kind)
  const names = readNames(statement(db, 'SELECT aliases FROM blocks WHERE id = ?', { pluck: true }).get(id) as string | null)
  if (names.includes(main)) {
    statement(db, 'UPDATE blocks SET aliases = ? WHERE id = ?').run(namesColumn(names.filter((n) => n !== main)), id)
  }
}

// --- labels that wait for the edit's end -----------------------------------

/** Per open index: block id -> its text before the first deferred save. */
const deferred = new WeakMap<Database, Map<string, string>>()

function deferredOf(db: Database): Map<string, string> {
  let map = deferred.get(db)
  if (map === undefined) {
    map = new Map()
    deferred.set(db, map)
  }
  return map
}

/** A typing save: the labels wait, from the text the block had before the first. */
export function deferLabels(db: Database, id: string, fromContent: string): void {
  const map = deferredOf(db)
  if (!map.has(id)) map.set(id, fromContent)
}

/** The text the block's labels still read, if its typing deferred them. Clears it. */
export function takeDeferredLabels(db: Database, id: string): string | undefined {
  const map = deferred.get(db)
  const from = map?.get(id)
  map?.delete(id)
  return from
}

/** The edit ended: the labels the typing deferred follow, once. */
export function settleLabels(ctx: Ctx, id: string): void {
  const from = takeDeferredLabels(ctx.db, id)
  if (from === undefined) return
  const row = statement(ctx.db, 'SELECT content, kind FROM blocks WHERE id = ?').get(id) as
    | { content: string; kind: string | null }
    | undefined
  if (row === undefined) return
  ctx.db.transaction(() => relabelRename(ctx.db, id, from, row.content, row.kind, nowMs()))()
  ctx.requestOrgSync()
}

/** Every block whose labels still wait: the workspace is closing. */
export function settleAllLabels(ctx: Ctx): void {
  for (const id of [...(deferred.get(ctx.db)?.keys() ?? [])]) settleLabels(ctx, id)
}

// Two tag blocks of one name joined into one (EA13b, EA13d): the second's
// fields, Template rows, settings where the first has none, lineage and
// links taken by the first, and the second gone. Two devices that each made
// #book before they met join them at the merge (`document/merge-upkeep.ts`),
// and a tag restored from the trash beside one made since joins it
// (`trash.ts`, your answer of 2026-11-07): a tag's name is one tag. A
// tag's Fields or Template restored beside a live one of its kind joins it
// the same way (`joinRestoredContainer`, backlog #155).

import { FIELDS_KIND, TEMPLATE_KIND } from '@aleph/org'
import { TAGS_BLOCK_ID, formatOrgLink } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { updateBlock } from './block-edits.js'
import { ensureTagContainer, getTagContainer, syncTagTemplate } from './tag-blocks.js'
import { rebindPropertyValueRef } from './block-properties.js'
import { reconcileTagFields } from './typed-field-rows.js'
import type { Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { blocksAtOrBelow, wouldCycle } from './tag-lineage.js'
import { quoteIdent } from '../db/sql.js'

/** The rows under `from` moved to the end of `to`; one whose block `to` holds already goes. */
function moveRowsInto(ctx: Ctx, from: string, to: string): void {
  const { db } = ctx
  const holds = statement(db, 'SELECT 1 FROM placements WHERE parent_id = ? AND block_id = ?', { pluck: true })
  const moveTo = statement(db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  const dropPlace = statement(db, 'DELETE FROM placements WHERE id = ?')
  const rows = statement(db, 'SELECT id, block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid').all(from) as Array<{ id: string; block_id: string }>
  for (const c of rows) {
    if (holds.get(to, c.block_id) !== undefined) dropPlace.run(c.id)
    else moveTo.run(to, positionAfterLast(db, to), c.id)
  }
}

/** `other`, a second tag block of `name`, joined into `kept`. */
export function joinTag(ctx: Ctx, now: number, kept: string, other: string, name: string): void {
  const { db } = ctx
  const childrenOf = statement(db, 'SELECT id, block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid')
  const holds = statement(db, 'SELECT 1 FROM placements WHERE parent_id = ? AND block_id = ?', { pluck: true })
  const moveTo = statement(db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  const dropPlace = statement(db, 'DELETE FROM placements WHERE id = ?')

  // Its fields, its Template's rows, and any row of its own, which the
  // containers' pass files into the Template.
  const containers: string[] = []
  for (const kind of [FIELDS_KIND, TEMPLATE_KIND]) {
    const from = getTagContainer(ctx, other, kind)
    if (from === null) continue
    containers.push(from)
    moveRowsInto(ctx, from, ensureTagContainer(ctx, kept, kind, now))
  }
  for (const c of childrenOf.all(other) as Array<{ id: string; block_id: string }>) {
    if (containers.includes(c.block_id)) continue
    if (holds.get(kept, c.block_id) !== undefined) dropPlace.run(c.id)
    else moveTo.run(kept, positionAfterLast(db, kept), c.id)
  }
  const fields = getTagContainer(ctx, kept, FIELDS_KIND)
  if (fields !== null) reconcileTagFields(ctx, fields)

  // Its settings, where the kept tag has none of its own; the tags it
  // extends, unless that would close a loop; the tags that extend it, and
  // the tag it is a default of, now the kept one.
  for (const table of ['tag_colors', 'tag_tasks', 'tag_clippings', 'tag_children', 'tag_text_formulas'] as const) {
    const columns = (statement(db, `SELECT name FROM pragma_table_info('${table}')`, { pluck: true }).all() as string[]).filter(c => c !== 'tag_id')
    const list = columns.map(quoteIdent).join(', ')
    statement(db, `INSERT OR IGNORE INTO ${table} (tag_id${columns.length > 0 ? `, ${list}` : ''}) SELECT ?${columns.length > 0 ? `, ${list}` : ''} FROM ${table} WHERE tag_id = ?`).run(kept, other)
  }
  const extendsOf = db.prepare('SELECT parent_id, position FROM tag_extends WHERE tag_id = ? ORDER BY position').all(other) as Array<{ parent_id: string; position: number }>
  const extendNext = statement(db, 'SELECT COALESCE(MAX(position), -1) + 1 FROM tag_extends WHERE tag_id = ?', { pluck: true })
  for (const e of extendsOf) {
    if (e.parent_id === kept || wouldCycle(db, kept, e.parent_id)) continue
    statement(db, 'INSERT OR IGNORE INTO tag_extends (tag_id, parent_id, position) VALUES (?, ?, ?)').run(kept, e.parent_id, extendNext.get(kept))
  }
  for (const tagId of statement(db, 'SELECT tag_id FROM tag_extends WHERE parent_id = ?', { pluck: true }).all(other) as string[]) {
    if (tagId === kept || wouldCycle(db, tagId, kept)) continue
    statement(db, 'INSERT OR IGNORE INTO tag_extends (tag_id, parent_id, position) VALUES (?, ?, ?)').run(tagId, kept, extendNext.get(tagId))
  }
  db.prepare('UPDATE OR IGNORE tag_children SET child_id = ? WHERE child_id = ?').run(kept, other)
  // What Aleph uses it for (CLAUDE.md, rule 12), where the kept tag has no role of its own.
  db.prepare('UPDATE blocks SET role = (SELECT role FROM blocks WHERE id = ?) WHERE id = ? AND role IS NULL').run(other, kept)

  // Links to it, in texts and in values, and its places outside Tags: a pin, a clone.
  const linkTo = new RegExp(`\\[\\[id:${other}\\](?:\\[(?:[^\\]]|\\](?!\\]))*\\])?\\]`, 'g')
  const texts = db
    .prepare(
      "SELECT id, content FROM blocks WHERE id IN (SELECT source_id FROM block_links WHERE target = ? AND kind = 'id' AND source_kind = 'block')",
    )
    .all(other) as Array<{ id: string; content: string }>
  for (const t of texts) {
    const after = t.content.replace(linkTo, formatOrgLink(kept, name))
    if (after !== t.content) updateBlock(ctx, t.id, after, null)
  }
  for (const valueId of statement(db, 'SELECT id FROM block_property_values WHERE ref_block_id = ?', { pluck: true }).all(other) as string[]) {
    rebindPropertyValueRef(ctx, valueId, kept, name)
  }
  db.prepare(`UPDATE OR IGNORE placements SET block_id = ? WHERE block_id = ? AND parent_id != '${TAGS_BLOCK_ID}'`).run(kept, other)

  // It goes, with its emptied containers: History keeps the version before.
  const gone = [other, ...containers]
  db.prepare('DELETE FROM placements WHERE block_id IN (SELECT value FROM json_each(?))').run(JSON.stringify(gone))
  db.prepare('DELETE FROM blocks WHERE id IN (SELECT value FROM json_each(?))').run(JSON.stringify(gone))
}

/**
 * A tag's Fields or Template back from the trash beside a live one of its
 * kind, which the tag made while it was gone, joins it: its rows move into
 * the live one, after the rows there, and it goes, as a restored tag joins
 * a live tag of its name (backlog #155, your answer of 2026-12-07). Left
 * two, only the first by position fed the tag's blocks. The live one, or
 * null when there is none to join.
 */
export function joinRestoredContainer(ctx: Ctx, blockId: string, now: number): string | null {
  const { db } = ctx
  const own = statement(
    db,
    'SELECT b.kind, p.parent_id AS tag, t.content AS name FROM blocks b JOIN placements p ON p.block_id = b.id ' +
      'JOIN blocks t ON t.id = p.parent_id JOIN placements tp ON tp.block_id = t.id AND tp.parent_id = ? WHERE b.id = ?',
  ).get(TAGS_BLOCK_ID, blockId) as { kind: string | null; tag: string; name: string } | undefined
  if (own === undefined || (own.kind !== FIELDS_KIND && own.kind !== TEMPLATE_KIND)) return null
  const live = statement(
    db,
    'SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id ' +
      'WHERE p.parent_id = ? AND b.kind = ? AND b.id != ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position, p.rowid',
    { pluck: true },
  ).get(own.tag, own.kind, blockId) as string | undefined
  if (live === undefined) return null
  moveRowsInto(ctx, blockId, live)
  // Emptied, it goes: History keeps the version before.
  statement(db, 'DELETE FROM placements WHERE block_id = ?').run(blockId)
  statement(db, 'DELETE FROM blocks WHERE id = ?').run(blockId)
  if (own.kind === FIELDS_KIND) reconcileTagFields(ctx, live)
  else if (blocksAtOrBelow(db, own.name).length > 0) syncTagTemplate(ctx, own.name, now)
  return live
}

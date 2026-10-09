// Two repairs the load makes on the clone surface
// (docs/plans/clones-pills-links.md, decisions 1 and 7). Both bring a file
// to the state a session's own gestures reach, for files written by older
// builds and edits outside Aleph alike. Both write the index raw: a load is
// no user action, so nothing enters history, and the save after the load
// writes the result.
//
// - A day placed outside its month, a clone made before dates became links
//   (2026-09-25), becomes a row of its own holding a link to the day, as a
//   date @-mention writes it.
// - A row whose whole text is one link, with nothing else of its own, becomes
//   a placement of the linked node, as it does when its row loses focus
//   (`convertToClone`, through the same guards). A row the guards refuse
//   stays a row holding the link.

import type { Database } from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { ANCHOR_BLOCK_IDS, FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, MONTH_NAMES, formatDayLabel, formatOrgLink } from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/org'
import { AppError } from '../services/context.js'
import { soleLinkTarget } from '../services/canonical.js'
import { isCalendarBlock } from '../services/calendar-blocks.js'
import { cloneTarget } from '../services/placements.js'

/**
 * Every placement of a calendar day other than its home under its month, a
 * pin, or a Library entry: the day's row there becomes a block of its own
 * whose text is the day's link, labelled as a date mention is.
 */
export function convertDayClonesToLinks(db: Database): void {
  const days = db
    .prepare(
      `SELECT d.block_id AS day, d.parent_id AS month, md.content AS monthName, yd.content AS year, dd.content AS dayNum
         FROM placements y
         JOIN blocks yd ON yd.id = y.block_id
         JOIN placements m ON m.parent_id = y.block_id
         JOIN blocks md ON md.id = m.block_id
         JOIN placements d ON d.parent_id = m.block_id
         JOIN blocks dd ON dd.id = d.block_id
        WHERE y.parent_id = ?`,
    )
    .all(DAYS_BLOCK_ID) as Array<{ day: string; month: string; monthName: string; year: string; dayNum: string }>
  if (days.length === 0) return
  const elsewhere = db.prepare(
    `SELECT id, created_at FROM placements
      WHERE block_id = ? AND parent_id IS NOT ? AND parent_id IS NOT ? AND parent_id IS NOT ?`,
  )
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, NULL, ?, ?)',
  )
  const repoint = db.prepare('UPDATE placements SET block_id = ?, is_reference = 0 WHERE id = ?')
  for (const { day, month, monthName, year, dayNum } of days) {
    // Rows written inside a year or a month are content, never days.
    if (!/^\d{4}$/.test(year) || !MONTH_NAMES.includes(monthName) || !/^\d{1,2}$/.test(dayNum)) continue
    const clones = elsewhere.all(day, month, FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID) as Array<{
      id: string
      created_at: number
    }>
    if (clones.length === 0) continue
    const label = formatDayLabel(Number(dayNum), monthName, Number(year))
    for (const clone of clones) {
      const row = randomUUID()
      insertBlock.run(row, formatOrgLink(day, label), clone.created_at, clone.created_at)
      repoint.run(row, clone.id)
    }
  }
}

/**
 * Every block that is one `[[id:…]]` link and nothing else of its own (no
 * rows under it, no note, task, tags, fields, kind, other names or template
 * mark), in one place under a plain parent or Home, that nothing points at: its
 * place becomes a placement of the linked node, and the block goes. Its
 * whole text is the link, so the block holds nothing the placement doesn't.
 * Nothing pointing at it keeps a link elsewhere from coming back empty.
 */
export function convertSoleLinkWrappers(db: Database): void {
  const candidates = db
    .prepare(
      `SELECT b.id AS id, b.content AS content, p.id AS placement, p.parent_id AS parent
         FROM blocks b
         JOIN placements p ON p.block_id = b.id
         JOIN blocks parent ON parent.id = p.parent_id
        WHERE b.content LIKE '%[[id:%'
          AND b.kind IS NULL AND parent.kind IS NULL
          AND b.note = '' AND b.task_state IS NULL AND b.planning IS NULL
          AND b.template_tag IS NULL AND b.template_source_id IS NULL
          AND (b.aliases IS NULL OR b.aliases = '')
          AND b.id NOT IN (SELECT block_id FROM trash)
          AND (SELECT COUNT(*) FROM placements WHERE block_id = b.id) = 1
          AND NOT EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM block_tags t WHERE t.block_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM block_properties bp WHERE bp.block_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM block_hidden_fields h WHERE h.block_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM block_views w WHERE w.block_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM block_property_values v WHERE v.ref_block_id = b.id)`,
    )
    .all() as Array<{ id: string; content: string; placement: string; parent: string }>
  if (candidates.length === 0) return
  // Something else naming the block: a link in any text, a saved search, a
  // tag's task setting.
  const linkedFrom = db.prepare(
    `SELECT 1 FROM blocks WHERE id != ? AND instr(content, ?) > 0
     UNION ALL SELECT 1 FROM block_search_queries WHERE instr(query_json, ?) > 0
     UNION ALL SELECT 1 FROM tag_tasks WHERE ? IN (field_id, done_id, todo_id)
     LIMIT 1`,
  )
  const repoint = db.prepare('UPDATE placements SET block_id = ?, is_reference = 1 WHERE id = ?')
  const drop = db.prepare('DELETE FROM blocks WHERE id = ?')
  const ctx = { db, requestOrgSync: () => {} }
  for (const { id, content, placement, parent } of candidates) {
    // Under an anchor other than Home the rows are structure: tags, days,
    // definitions, pins.
    if (parent !== HOME_BLOCK_ID && ANCHOR_BLOCK_IDS.has(parent)) continue
    const target = soleLinkTarget(content.trim())
    if (target === null || target === id || isCalendarBlock(db, target)) continue
    if (linkedFrom.get(id, `[[id:${id}]`, id, id) !== undefined) continue
    let node: string
    try {
      node = cloneTarget(ctx, parent, id, target)
    } catch (e) {
      if (e instanceof AppError) continue
      throw e
    }
    repoint.run(node, placement)
    drop.run(id)
  }
}

// Deleting a Library row (O7, docs/plans/o7-home-and-library.md, Q1).
//
// A Library entry can't be removed on its own: the filing rule would put it
// back. So deleting a top-level Library row deletes the node, one of two
// ways (the user's answer of 2026-11-14, revising O7's Q1):
//
// Delete everywhere, the dialog's main button: the node goes to the Trash
// with its rows (a row of it that lives elsewhere too stays there), every
// other place of it is taken out, and each row that stood for it goes to the
// Trash with its rows.
//
// Keep plain copies, beside it, the way O7 had it:
// - each place it held outside the Library gets an ordinary row with its
//   text, note and its own copy of the node's children (a child that lives
//   elsewhere too stays shared, placed under the copy);
// - each row that stood for it keeps its own children and takes its text.
//
// Both ways, each mention keeps its label as plain text, and each property
// value that named it gets a plain block of its own, holding its name.
//
// Everything done is written into a receipt, so undo puts it all back.

import { randomUUID } from 'node:crypto'
import { newBlockId } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, unescapeOrgLabel } from '@aleph/org'
import type { DissolvedLibraryNode, LibraryNodeUsage } from '@aleph/shared'
import { AppError, nowMs, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { livenessOf, reconcileLibraryFiling, standIns, type Liveness } from './library-filing.js'
import { stripOrgLinks } from './placements.js'
import { restoreBlock, trashBlock } from './trash.js'
import { notCode } from './code-blocks.js'

interface Place {
  id: string
  parent_id: string
  position: string
  is_reference: number
}

function outsidePlaces(db: Database, blockId: string, live: Liveness): Place[] {
  return (
    db
      .prepare('SELECT id, parent_id, position, is_reference FROM placements WHERE block_id = ? ORDER BY rowid')
      .all(blockId) as Array<Place & { parent_id: string | null }>
  ).filter(
    (p): p is Place =>
      p.parent_id !== null &&
      p.parent_id !== LIBRARY_BLOCK_ID &&
      p.parent_id !== FAVORITES_BLOCK_ID &&
      live.has(p.parent_id),
  )
}

/** Live blocks, other than the node and its stand-ins, whose text links to it. */
function mentioning(db: Database, blockId: string, live: Liveness, skip: Set<string>): string[] {
  return (
    db
      .prepare(
        "SELECT l.source_id FROM block_links l JOIN blocks b ON b.id = l.source_id WHERE l.target = ? AND l.kind = 'id' " +
          `AND l.source_kind = 'block' AND l.source_id != ? AND ${notCode('b')}`,
      )
      .pluck()
      .all(blockId, blockId) as string[]
  ).filter(id => live.has(id) && !skip.has(id))
}

/** `content` with every link to `blockId` replaced by its label. */
function unlink(content: string, blockId: string): string {
  const open = `[[id:${blockId}][`
  let out = ''
  let rest = content
  for (;;) {
    const at = rest.indexOf(open)
    if (at === -1) return out + rest
    const labelStart = at + open.length
    const end = rest.indexOf(']]', labelStart)
    if (end === -1) return out + rest
    out += rest.slice(0, at) + unescapeOrgLabel(rest.slice(labelStart, end))
    rest = rest.slice(end + 2)
  }
}

/** What deleting the Library row would touch, for the warning. */
export function libraryNodeUsage(ctx: Ctx, blockId: string): LibraryNodeUsage {
  const { db } = ctx
  const live = livenessOf(db)
  const stand = standIns(db, blockId)
  return {
    places: outsidePlaces(db, blockId, live).length + stand.length,
    mentions: mentioning(db, blockId, live, new Set(stand)).length,
    values: db.prepare('SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ?').pluck().get(blockId) as number,
  }
}

/**
 * A plain copy of `sourceId`'s children under `targetId`. A child placed
 * somewhere else too is shared: placed under the copy, never duplicated.
 */
function copyChildren(db: Database, sourceId: string, targetId: string, now: number): void {
  const children = db
    .prepare(
      'SELECT b.id AS id, b.content AS content, b.note AS note, p.position AS position, ' +
        '(SELECT COUNT(*) FROM placements WHERE block_id = b.id) AS places ' +
        'FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
    )
    .all(sourceId) as Array<{ id: string; content: string; note: string; position: string; places: number }>
  const insertBlock = db.prepare(
    'INSERT INTO blocks (id, content, type, note, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)',
  )
  const insertPlacement = db.prepare(
    'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  for (const child of children) {
    if (child.places > 1) {
      insertPlacement.run(randomUUID(), child.id, targetId, child.position, now)
      continue
    }
    const copyId = newBlockId(now)
    insertBlock.run(copyId, child.content, child.note, now, now)
    insertPlacement.run(randomUUID(), copyId, targetId, child.position, now)
    copyChildren(db, child.id, copyId, now)
  }
}

/** Delete a top-level Library row: everywhere, or leaving plain copies behind. */
export function dissolveLibraryNode(ctx: Ctx, blockId: string, everywhere = false): DissolvedLibraryNode {
  const { db } = ctx
  const filed = db
    .prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?')
    .pluck()
    .get(blockId, LIBRARY_BLOCK_ID) as number
  if (filed === 0) throw AppError.invalidInput('Only a Library row is dissolved.')
  const node = db.prepare('SELECT content, note FROM blocks WHERE id = ?').get(blockId) as
    | { content: string; note: string }
    | undefined
  if (node === undefined) throw AppError.notFound(blockId)

  const now = nowMs()
  const live = livenessOf(db)
  const text = stripOrgLinks(node.content)
  const receipt: DissolvedLibraryNode = { blockId, copies: [], standIns: [], mentions: [], values: [] }
  const stand = standIns(db, blockId)
  if (everywhere) receipt.everywhere = { removed: [], standIns: stand }

  db.transaction(() => {
    for (const place of outsidePlaces(db, blockId, live)) {
      if (receipt.everywhere !== undefined) {
        const createdAt = statement(db, 'SELECT created_at FROM placements WHERE id = ?', { pluck: true }).get(place.id) as number
        db.prepare('DELETE FROM placements WHERE id = ?').run(place.id)
        receipt.everywhere.removed.push({ placementId: place.id, parentId: place.parent_id, position: place.position, isReference: place.is_reference !== 0, createdAt })
        continue
      }
      const copyId = newBlockId(now)
      db.prepare('INSERT INTO blocks (id, content, type, note, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)').run(
        copyId,
        node.content,
        node.note,
        now,
        now,
      )
      // The place keeps its row, and with it where the file writes it.
      db.prepare('UPDATE placements SET block_id = ?, is_reference = 0 WHERE id = ?').run(copyId, place.id)
      copyChildren(db, blockId, copyId, now)
      receipt.copies.push({ copyId, placementId: place.id, isReference: place.is_reference !== 0 })
    }

    for (const id of everywhere ? [] : stand) {
      const before = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string
      db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(text, now, id)
      receipt.standIns.push({ blockId: id, before })
    }

    for (const id of mentioning(db, blockId, live, new Set(stand))) {
      const before = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string
      db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(unlink(before, blockId), now, id)
      receipt.mentions.push({ blockId: id, before })
    }

    const values = db
      .prepare('SELECT id FROM block_property_values WHERE ref_block_id = ?')
      .pluck()
      .all(blockId) as string[]
    for (const valueId of values) {
      const plainId = newBlockId(now)
      db.prepare('INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(
        plainId,
        text,
        now,
        now,
      )
      db.prepare('UPDATE block_property_values SET ref_block_id = ?, updated_at = ? WHERE id = ?').run(
        plainId,
        now,
        valueId,
      )
      receipt.values.push({ valueId, plainId })
    }
  })()

  trashBlock(ctx, blockId)
  // The rows that stood for it go too, with what they held.
  for (const id of receipt.everywhere?.standIns ?? []) trashBlock(ctx, id)
  ctx.requestOrgSync()
  return receipt
}

/** Undo of `dissolveLibraryNode`: the node, its places, its links. */
export function undissolveLibraryNode(ctx: Ctx, receipt: DissolvedLibraryNode): void {
  const { db } = ctx
  const now = nowMs()
  const shared: string[] = []
  restoreBlock(ctx, receipt.blockId)
  for (const id of receipt.everywhere?.standIns ?? []) restoreBlock(ctx, id)
  db.transaction(() => {
    for (const place of receipt.everywhere?.removed ?? []) {
      db.prepare('INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, ?, ?)').run(
        place.placementId,
        receipt.blockId,
        place.parentId,
        place.position,
        place.createdAt,
        place.isReference ? 1 : 0,
      )
    }
    for (const copy of receipt.copies) {
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(copy.copyId, now)
      db.prepare('UPDATE placements SET block_id = ?, is_reference = ? WHERE id = ?').run(
        receipt.blockId,
        copy.isReference ? 1 : 0,
        copy.placementId,
      )
    }
    for (const s of [...receipt.standIns, ...receipt.mentions]) {
      db.prepare('UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(s.before, now, s.blockId)
    }
    for (const v of receipt.values) {
      db.prepare('UPDATE block_property_values SET ref_block_id = ?, updated_at = ? WHERE id = ?').run(
        receipt.blockId,
        now,
        v.valueId,
      )
      db.prepare('INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(v.plainId, now)
    }
    // A child the copies shared loses the places they gave it, so its count
    // of renderings is what it was. What the copies own stays with them, in
    // the trash.
    for (const copy of receipt.copies) {
      const under = db.prepare('SELECT id, block_id FROM placements WHERE parent_id = ?').all(copy.copyId) as Array<{
        id: string
        block_id: string
      }>
      for (const p of under) {
        const places = db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(p.block_id) as number
        if (places > 1) {
          db.prepare('DELETE FROM placements WHERE id = ?').run(p.id)
          shared.push(p.block_id)
        }
      }
    }
  })()
  reconcileLibraryFiling(ctx, receipt.blockId, ...shared)
  ctx.requestOrgSync()
}

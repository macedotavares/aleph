// Deleting a Library row (O7, docs/plans/o7-home-and-library.md, Q1).
//
// A Library entry can't be removed on its own: the filing rule would put it
// back. So deleting a top-level Library row takes the node out of the
// Library, one of two ways (the user's answers of 2026-11-14 and
// 2026-12-12, docs/plans/keep-plain-copies.md):
//
// Delete everywhere, the dialog's main button: the node goes to the Trash
// with its rows (a row of it that lives elsewhere too stays there) and with
// every place it held, as any trashed row keeps its places, so its Trash
// entry shows the page it stood on and Restore puts it back on each (the
// user's answer of 2026-11-15); each row that stood for it goes to the
// Trash with its rows. Each mention keeps its label as plain text.
//
// Keep it where it is, beside it:
// - the node stays at its home place (its first place in the order the file
//   writes it in full at), its tags off and so out of the Library, with its
//   id, its rows, its fields, its task box, its links and its History;
// - each other place it held gets a copy of it, made as Duplicate makes one,
//   with its record but its tags and copies of the rows under it (a row that
//   lives elsewhere too stays shared, placed under the copy);
// - each row that stood for it keeps its own children and takes its text.
// A node with no row of its own outside the Library has no home to keep it:
// it goes to the Trash, its mentions plain text, as Delete everywhere's are.
//
// Both ways each property value that named it gets a plain block of its
// own, holding the label it showed.
//
// Everything done is written into a receipt, so undo puts it all back.
// Delete everywhere also keeps what it made plain on the node's trash row,
// which the Trash's Restore reads (`trash-relink.ts`).

import { hostTimeZone, newBlockId, now as clockNow } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, labelAsText, parseFragment, unlinkedColumn, type FragmentNode } from '@aleph/org'
import type { DissolvedLibraryNode, LibraryNodeUsage, TrashUnlinked } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { fieldCount, CANONICAL_ORDER } from './node-places.js'
import { liveAmong, livenessOf, reconcileLibraryFiling, reconcileLibraryFilingOf, standIns, valueTargets, type Liveness } from './library-filing.js'
import { stripOrgLinks } from './org-links.js'
import { restoreBlock, trashBlock } from './trash.js'
import { notCode } from './code-blocks.js'
import { nodeText } from './rows-clipboard.js'
import { insertNode, type Run } from './paste-node.js'
import { readFieldLookups } from './drawer-fields.js'
import { shownAsText } from './value-labels.js'

interface Place {
  id: string
  parent_id: string
  position: string
  is_reference: number
}

/**
 * The node's places outside the Library and Favorites, under a live
 * parent, in the order the file writes it in full at the first (rule §3,
 * `CANONICAL_ORDER`): the first is its home.
 */
function outsidePlaces(db: Database, blockId: string, live: Liveness): Place[] {
  return (
    statement(db, `SELECT id, parent_id, position, is_reference FROM placements WHERE block_id = ? ORDER BY ${CANONICAL_ORDER}`).all(
      blockId,
    ) as Array<Omit<Place, 'parent_id'> & { parent_id: string | null }>
  ).filter(
    (p): p is Place =>
      p.parent_id !== null &&
      p.parent_id !== LIBRARY_BLOCK_ID &&
      p.parent_id !== FAVORITES_BLOCK_ID &&
      live.has(p.parent_id),
  )
}

/**
 * Live blocks, other than the node and its stand-ins, whose text links to
 * it. Their liveness is asked in one read (`liveAmong`): the count is shown,
 * so every one is asked, and a walk each cost a statement per mention.
 */
function mentioning(db: Database, blockId: string, skip: Set<string>): string[] {
  const sources = (
    statement(
      db,
      "SELECT l.source_id FROM block_links l JOIN blocks b ON b.id = l.source_id WHERE l.target = ? AND l.kind = 'id' " +
        `AND l.source_kind = 'block' AND l.source_id != ? AND ${notCode('b')}`,
      { pluck: true },
    ).all(blockId, blockId) as string[]
  ).filter(id => !skip.has(id))
  const live = liveAmong(db, sources)
  return sources.filter(id => live.has(id))
}

/** `content` with every link to `blockId` replaced by its label, as text that reads as the label did (`labelAsText`). */
export function unlink(content: string, blockId: string): string {
  const open = `[[id:${blockId}][`
  let out = ''
  let rest = content
  for (;;) {
    const at = rest.indexOf(open)
    if (at === -1) return out + rest
    const labelStart = at + open.length
    const end = rest.indexOf(']]', labelStart)
    if (end === -1) return out + rest
    out += rest.slice(0, at) + labelAsText(rest.slice(labelStart, end))
    rest = rest.slice(end + 2)
  }
}

/** What deleting the Library row would touch, for the warning. */
export function libraryNodeUsage(ctx: Ctx, blockId: string): LibraryNodeUsage {
  const { db } = ctx
  const live = livenessOf(db)
  const stand = standIns(db, blockId)
  const own = outsidePlaces(db, blockId, live).length
  return {
    places: own + stand.length,
    // The home place keeps the node; a node with none keeps no place.
    copies: Math.max(own - 1, 0),
    mentions: mentioning(db, blockId, new Set(stand)).length,
    values: fieldCount(db, blockId),
  }
}

/** Every heading of a copy, its tags taken off: a copy keeps its record but its tags. */
function untagged(node: FragmentNode): void {
  node.block.tags = []
  for (const child of node.children) untagged(child)
}

/**
 * A copy of `blockId` at `place`, made as Duplicate makes one: the node
 * written as the file writes it and read back as a paste reads it, so it
 * keeps its record (kind, query, view, task box, fields, note), its times
 * and other names, with a new id, and the rows under it come as copies too.
 * A row that lives elsewhere as well is placed under the copy, shared. The
 * place's row is pointed at the copy. Returns the copy's id; `run.touched`
 * gathers what the copy made or placed, for the filing.
 */
function copyAt(ctx: Ctx, blockId: string, place: Place, run: Run): string {
  const { db } = ctx
  const root = parseFragment(nodeText(ctx, blockId), hostTimeZone()).roots[0]
  if (root === undefined) throw AppError.notFound(blockId)
  untagged(root)
  const made = insertNode(ctx, root, place.parent_id, place.position, run)
  if (made === null) throw AppError.invalidInput(`The copy of ${blockId} places a node again`)
  // The place keeps its row, and with it where the file writes it.
  statement(db, 'DELETE FROM placements WHERE id = ?').run(made.placementId)
  statement(db, 'UPDATE placements SET block_id = ?, is_reference = 0 WHERE id = ?').run(made.blockId, place.id)
  return made.blockId
}

/**
 * Each value naming the node gets a plain node of its own, the value as it
 * showed: its own label when it has one, else the node's name as a value
 * names it (a code block's first line, one line as every plain node's text
 * is, #1810), as text that reads as it did (`shownAsText`, #1850). Its label
 * then follows the plain node, stored empty, as a load of the files stores
 * it (#1809). Returns each value's holder, plain node and own label, for the
 * trash row's record, so the Trash's Restore gives the value its label back.
 */
function plainValues(db: Database, blockId: string, node: { content: string; kind: string | null }, now: number, receipt: DissolvedLibraryNode): TrashUnlinked['values'] {
  const values = statement(
    db,
    'SELECT v.id AS id, v.value AS value, bp.block_id AS holder FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ?',
  ).all(blockId) as Array<{ id: string; value: string; holder: string }>
  const holders: TrashUnlinked['values'] = []
  for (const { id: valueId, value: label, holder } of values) {
    const plainId = newBlockId(now)
    const text = shownAsText(label, node.content, node.kind)
    statement(db, 'INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)').run(plainId, text, now, now)
    statement(db, "UPDATE block_property_values SET ref_block_id = ?, value = '', updated_at = ? WHERE id = ?").run(plainId, now, valueId)
    receipt.values.push({ valueId, plainId, label })
    holders.push({ holderId: holder, plainId, ...(label !== '' ? { label } : {}) })
  }
  return holders
}

/** Delete a top-level Library row: everywhere, or keeping it where it is. */
export function dissolveLibraryNode(ctx: Ctx, blockId: string, everywhere = false): DissolvedLibraryNode {
  const { db } = ctx
  const filed = statement(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?', { pluck: true }).get(
    blockId,
    LIBRARY_BLOCK_ID,
  ) as number
  if (filed === 0) throw AppError.invalidInput('Only a Library row is dissolved.')
  const node = statement(db, 'SELECT content, note, kind FROM blocks WHERE id = ?').get(blockId) as
    | { content: string; note: string; kind: string | null }
    | undefined
  if (node === undefined) throw AppError.notFound(blockId)

  const now = clockNow()
  const live = livenessOf(db)
  const text = stripOrgLinks(node.content)
  const receipt: DissolvedLibraryNode = { blockId, copies: [], standIns: [], mentions: [], values: [] }
  const stand = standIns(db, blockId)
  if (everywhere) receipt.everywhere = { standIns: stand }
  // Delete everywhere leaves the places where they are: the trash row hides
  // the node at each, and Restore shows it there again.
  const [home, ...others] = everywhere ? [] : outsidePlaces(db, blockId, live)
  const touched: string[] = []
  const holders: TrashUnlinked['values'] = []

  db.transaction(() => {
    if (home !== undefined) {
      const run: Run = {
        now,
        lookups: readFieldLookups(db),
        tags: [],
        touched,
        refused: 0,
        headings: [],
        origin: null,
        keepBoxes: true,
        keepRecord: true,
      }
      for (const place of others) {
        const copyId = copyAt(ctx, blockId, place, run)
        receipt.copies.push({ copyId, placementId: place.id, isReference: place.is_reference !== 0 })
      }
      // The node stays at home: its tags off, its box, fields and values
      // kept, as taking a tag off keeps them; a place made with @ becomes
      // its own, so the filing takes the Library entry away.
      const tags = statement(db, 'SELECT tag, created_at AS createdAt FROM block_tags WHERE block_id = ? ORDER BY rowid').all(blockId) as Array<{
        tag: string
        createdAt: number
      }>
      const library = statement(db, 'SELECT id AS placementId, position, created_at AS createdAt FROM placements WHERE block_id = ? AND parent_id = ?').get(
        blockId,
        LIBRARY_BLOCK_ID,
      ) as { placementId: string; position: string; createdAt: number } | undefined
      statement(db, 'DELETE FROM block_tags WHERE block_id = ?').run(blockId)
      statement(db, 'UPDATE placements SET is_reference = 0 WHERE id = ?').run(home.id)
      receipt.kept = { placementId: home.id, wasReference: home.is_reference !== 0, tags, library: library ?? null }
    }

    for (const id of everywhere ? [] : stand) {
      const before = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string
      statement(db, 'UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(text, now, id)
      receipt.standIns.push({ blockId: id, before, after: text })
    }

    // A node kept where it is keeps its mentions' links.
    for (const id of home !== undefined ? [] : mentioning(db, blockId, new Set(stand))) {
      const before = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true }).get(id) as string
      const after = unlink(before, blockId)
      statement(db, 'UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(after, now, id)
      receipt.mentions.push({ blockId: id, before, after })
    }

    holders.push(...plainValues(db, blockId, node, now, receipt))
  })()

  if (home === undefined) {
    trashBlock(ctx, blockId)
    // The rows that stood for it go too, with what they held.
    for (const id of receipt.everywhere?.standIns ?? []) trashBlock(ctx, id)
    if (everywhere) keepUnlinked(db, receipt, holders)
  } else {
    // Out of the Library, and the copies and what they hold filed as any
    // row is (a value a copy's field holds, a row it shares).
    reconcileLibraryFilingOf(ctx, [blockId, ...touched, ...valueTargets(db, touched)])
  }
  ctx.requestOrgSync()
  return receipt
}

/**
 * What a Delete everywhere made plain, kept on the node's trash row, so the
 * Trash's Restore points it back days later or on another computer
 * (`trash-relink.ts`, docs/plans/restore-puts-links-back.md). A mention
 * whose text, or a value whose label, holds a line break is left out: the
 * trash file keeps each on one drawer line, so it would not read back as it
 * is.
 */
function keepUnlinked(db: Database, receipt: DissolvedLibraryNode, values: TrashUnlinked['values']): void {
  const mentions = receipt.mentions.filter(m => !/[\r\n]/u.test(m.before)).map(m => ({ blockId: m.blockId, before: m.before }))
  const column = unlinkedColumn({ mentions, values: values.filter(v => !/[\r\n]/u.test(v.label ?? '')) })
  if (column !== null) statement(db, 'UPDATE trash SET unlinked = ? WHERE block_id = ? AND root_id IS NULL').run(column, receipt.blockId)
}

/** Keep it where it is, undone at the home place: the tags back on, the @ back, the Library entry back where it stood. */
function putKeptBack(db: Database, blockId: string, kept: NonNullable<DissolvedLibraryNode['kept']>): void {
  for (const { tag, createdAt } of kept.tags) {
    statement(db, 'INSERT OR IGNORE INTO block_tags (block_id, tag, created_at) VALUES (?, ?, ?)').run(blockId, tag, createdAt)
  }
  statement(db, 'UPDATE placements SET is_reference = ? WHERE id = ?').run(kept.wasReference ? 1 : 0, kept.placementId)
  // Where it stood: the filing would put it after a page made in the same minute.
  const { library } = kept
  if (library === null) return
  statement(db, 'INSERT OR IGNORE INTO placements (id, block_id, parent_id, position, created_at) SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?)').run(
    library.placementId,
    blockId,
    LIBRARY_BLOCK_ID,
    library.position,
    library.createdAt,
    blockId,
    LIBRARY_BLOCK_ID,
  )
}

/**
 * A child the copies shared loses the places they gave it, so its count of
 * renderings is what it was. What the copies own stays with them, in the
 * trash. Returns the shared children, for the filing.
 */
function unshareCopies(db: Database, copies: DissolvedLibraryNode['copies']): string[] {
  const shared: string[] = []
  for (const copy of copies) {
    const under = statement(db, 'SELECT id, block_id FROM placements WHERE parent_id = ?').all(copy.copyId) as Array<{
      id: string
      block_id: string
    }>
    for (const p of under) {
      const places = statement(db, 'SELECT COUNT(*) FROM placements WHERE block_id = ?', { pluck: true }).get(p.block_id) as number
      if (places > 1) {
        statement(db, 'DELETE FROM placements WHERE id = ?').run(p.id)
        shared.push(p.block_id)
      }
    }
  }
  return shared
}

/** Undo of `dissolveLibraryNode`: the node, its places, its tags, its links. */
export function undissolveLibraryNode(ctx: Ctx, receipt: DissolvedLibraryNode): void {
  const { db } = ctx
  const now = clockNow()
  const { kept } = receipt
  if (kept === undefined) restoreBlock(ctx, receipt.blockId)
  for (const id of receipt.everywhere?.standIns ?? []) restoreBlock(ctx, id)
  const shared = db.transaction(() => {
    if (kept !== undefined) putKeptBack(db, receipt.blockId, kept)
    for (const copy of receipt.copies) {
      statement(db, 'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(copy.copyId, now)
      statement(db, 'UPDATE placements SET block_id = ?, is_reference = ? WHERE id = ?').run(
        receipt.blockId,
        copy.isReference ? 1 : 0,
        copy.placementId,
      )
    }
    for (const s of [...receipt.standIns, ...receipt.mentions]) {
      statement(db, 'UPDATE blocks SET content = ?, updated_at = ? WHERE id = ?').run(s.before, now, s.blockId)
    }
    for (const v of receipt.values) {
      statement(db, 'UPDATE block_property_values SET ref_block_id = ?, value = ?, updated_at = ? WHERE id = ?').run(
        receipt.blockId,
        v.label,
        now,
        v.valueId,
      )
      statement(db, 'INSERT OR REPLACE INTO trash (block_id, trashed_at) VALUES (?, ?)').run(v.plainId, now)
    }
    return unshareCopies(db, receipt.copies)
  })()
  reconcileLibraryFiling(ctx, receipt.blockId, ...shared)
  ctx.requestOrgSync()
}

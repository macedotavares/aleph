// A shared node's rows between the index and its document
// (docs/plans/shared-node.md, D5, D6, D34): what the owner's Aleph reads
// from the index when it builds the document, and what a member's Aleph
// writes into the index when it joins.
//
// The build reads the blocks `shared_blocks` names for the node, after the
// node's home moved to the Shared node: each row's times, kind and text, and
// its child list in order. A row placed under the node whose heading another
// file writes (a clone of a node that lives elsewhere, a tagged row homed in
// the Library) is a list entry marked `r`, with no record: the owner's index
// shows it, and a member without the block sees nothing there until SN2
// draws it. A value in a field is in no list, and its record waits for SN3.
//
// A row's text goes into the document only where it comes back from the
// shared form exactly (`roundTrips`): a text that doesn't would be written
// back changed, so its record carries no text and no member edits it.

import type { Database } from 'better-sqlite3'
import { generateKeyBetween, roundTrips, type BlockKind, type DocumentEntry } from '@aleph/shared'
import { statement } from '../db/statements.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { getOrCreateToday } from '../services/calendar-dates.js'
import type { Ctx } from '../services/context.js'
import { positionAfterLast } from '../services/positions.js'
import { setBlockKind } from '../services/search.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { labelsOf } from './projection.js'
import type { SeedRow, SharedDocument } from './shared-document.js'

/** The rows a read of a node's rows passes between two words of how far it has got. */
const READ_TELLS = 128

/** A time as the files write it: to the minute. */
const minute = (ms: number): number => Math.floor(ms / 60_000) * 60_000

/** The blocks `shared_blocks` names for the shared node `nodeId`. */
export function sharedBlockIds(db: Database, nodeId: string): string[] {
  return statement(db, 'SELECT block_id FROM shared_blocks WHERE node_id = ?', { pluck: true }).all(nodeId) as string[]
}

/**
 * The rows of the shared node `nodeId` as its document is built from them, the
 * node first, each list in the index's order. `blocks` names the node's blocks
 * for a connection that can't read them from `shared_blocks` yet (the jobs
 * process, while the move's transaction is open); `each` hears how many rows
 * are read, every few of them.
 */
export function seedRowsOf(db: Database, nodeId: string, blocks?: readonly string[], each?: (done: number) => void): SeedRow[] {
  const shared = new Set(blocks ?? sharedBlockIds(db, nodeId))
  const row = statement(db, 'SELECT created_at AS created, updated_at AS updated, kind, content FROM blocks WHERE id = ?')
  const below = statement(db, 'SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position, rowid', { pluck: true })
  const labelOf = labelsOf(db)
  const out: SeedRow[] = []
  const seen = new Set<string>([nodeId])
  const walk = [nodeId]
  /** A row's child list, in order; each of the node's own rows met for the first time joins the walk. */
  const listOf = (id: string): DocumentEntry[] =>
    (below.all(id) as string[]).map((child) => {
      // The first place the walk meets is where the row's heading stands; any other place of it is a link line.
      if (!shared.has(child) || seen.has(child)) return { b: child, r: 1 }
      seen.add(child)
      walk.push(child)
      return { b: child }
    })
  // The list grows as the walk goes: each row met is read after the rows before it.
  for (const id of walk) {
    const held = row.get(id) as { created: number; updated: number; kind: string | null; content: string } | undefined
    if (held === undefined) continue
    const children = listOf(id)
    const kind = held.kind as BlockKind | null
    if (out.length % READ_TELLS === READ_TELLS - 1) each?.(out.length + 1)
    out.push({
      id,
      created: minute(held.created),
      updated: minute(held.updated),
      kind,
      content: roundTrips(held.content, labelOf, kind) ? held.content : null,
      children,
    })
  }
  return out
}

/** The index's text of each of `ids`, for the write record a build leaves beside the document. */
export function storedTexts(db: Database, ids: readonly string[]): Map<string, string> {
  const read = statement(db, 'SELECT content FROM blocks WHERE id = ?', { pluck: true })
  const out = new Map<string, string>()
  for (const id of ids) {
    const content = read.get(id) as string | undefined
    if (content !== undefined) out.set(id, content)
  }
  return out
}

/** Whether the index holds the block `id`. */
export function holdsBlock(db: Database, id: string): boolean {
  return statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
}

/** Whether the index holds `id` as a shared node: its home is the Shared node. */
export function isSharedNode(db: Database, id: string): boolean {
  return statement(db, 'SELECT 1 FROM shared_blocks WHERE block_id = ? AND node_id = ?').get(id, id) !== undefined
}

/** Makes one row from its record: the block with its id and its time, its kind, then its text. */
function makeRow(ctx: Ctx, document: SharedDocument, at: { id: string; parent: string; position: string }): void {
  const facts = document.facts(at.id)
  createBlock(ctx, '', null, at.parent, at.position, { id: at.id, ...(facts === null || facts.created === 0 ? {} : { created: facts.created }) })
  if (facts !== null && facts.kind !== null) setBlockKind(ctx, at.id, facts.kind, { labels: 'keep' })
  // The text is written at the time the record says the row was last edited: a member's file reads as the owner's did.
  const edited = facts === null || facts.updated === 0 ? undefined : facts.updated
  updateBlock(ctx, at.id, document.rowContent(at.id, labelsOf(ctx.db)) ?? '', null, { labels: 'keep', ...(edited === undefined ? {} : { at: edited }) })
}

/**
 * Makes a joined node's rows in the index from its document (D34): the node
 * as the last row of today's page, each row under it in its list's order,
 * then the node's home moved to the Shared node, which leaves a link line on
 * the day. A row the document marks `r`, whose heading lives in another
 * member's workspace, is passed over. The rows made, the node first. The
 * caller runs it with the guard lifted, inside one turn of the write line.
 */
export function makeRows(ctx: Ctx, document: SharedDocument, nodeId: string): string[] {
  return ctx.db.transaction(() => {
    const { dayId } = getOrCreateToday(ctx)
    makeRow(ctx, document, { id: nodeId, parent: dayId, position: positionAfterLast(ctx.db, dayId) })
    const made = [nodeId]
    const seen = new Set(made)
    // The list grows as the rows are made: each row's children follow the rows before it.
    for (const parent of made) {
      let last: string | null = null
      for (const entry of document.children(parent)) {
        if (entry.r === 1 || !document.has(entry.b) || seen.has(entry.b)) continue
        seen.add(entry.b)
        last = generateKeyBetween(last, null)
        makeRow(ctx, document, { id: entry.b, parent, position: last })
        made.push(entry.b)
      }
    }
    moveHomeToShared(ctx, nodeId)
    return made
  })()
}

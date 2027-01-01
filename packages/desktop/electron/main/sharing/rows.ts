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
// shows it, and so does a member's that holds the block; one without it keeps
// a private place there, the grey "private node" row (docs/plans/private-rows.md). A value in a field is in no list, and its record waits for SN3.
//
// A row's text goes into the document only where it comes back from the
// shared form exactly (`roundTrips`): a text that doesn't would be written
// back changed, so its record carries no text and no member edits it.

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import {
  LIBRARY_BLOCK_ID,
  generateKeyBetween,
  generateNKeysBetween,
  now as clockNow,
  present,
  roundTrips,
  type BlockKind,
  type DocumentEntry,
  type LabelOf,
} from '@aleph/shared'
import { sharedRoomOf, type SharedRoom } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { fillSharedBlocks, fillSharedBlocksSteps } from '../org-sync/shared-blocks.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { getOrCreateToday } from '../services/calendar-dates.js'
import type { Ctx } from '../services/context.js'
import { positionAfterLast } from '../services/positions.js'
import { dropPrivate, privateUnder, putPrivate } from '../services/private-places.js'
import { setBlockKind } from '../services/search.js'
import { moveHomeToSharedSteps, sharedHomePlace } from '../services/shared-home.js'
import { trashBlock } from '../services/trash.js'
import { runSteps } from '../services/write-line.js'
import { labelsOf } from './projection.js'
import { fileLines, refuses } from './refused.js'
import type { SeedRow, SharedDocument } from './shared-document.js'
import { isPrivateEntry } from './shared-reading.js'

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

/** Whether the index holds the block `id`. */
export function holdsBlock(db: Database, id: string): boolean {
  return statement(db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
}

/** Whether the index holds `id` as a shared node: its home is the Shared node. */
export function isSharedNode(db: Database, id: string): boolean {
  return statement(db, 'SELECT 1 FROM shared_blocks WHERE block_id = ? AND node_id = ?').get(id, id) !== undefined
}

/** Makes one row from its record: the block with its id and its time, its kind, then its text. The text as the index holds it. */
export function makeRow(ctx: Ctx, document: SharedDocument, labelOf: LabelOf, at: { id: string; parent: string; position: string }): string {
  const facts = document.facts(at.id)
  createBlock(ctx, '', null, at.parent, at.position, { id: at.id, ...(facts === null || facts.created === 0 ? {} : { created: facts.created }) })
  if (facts !== null && facts.kind !== null) setBlockKind(ctx, at.id, facts.kind, { labels: 'keep' })
  // The text is written at the time the record says the row was last edited: a member's file reads as the owner's did.
  const edited = facts === null || facts.updated === 0 ? undefined : facts.updated
  return updateBlock(ctx, at.id, document.rowContent(at.id, labelOf) ?? '', null, { labels: 'keep', ...(edited === undefined ? {} : { at: edited }) }).content
}

/** How a node lands in this index (`makeRowsSteps`). */
export interface Landing {
  /** On today's page, as its last row: a node joined by a link (D34). Without it the node is made under its home alone, in no place. */
  today: boolean
}

/**
 * Whether the index holds `id` as a stub: a block with nothing under it, no tag and no field, which is what a load
 * makes of a node the files only link to. An index built again from the files holds one for a node someone else
 * shared that a row of this person's links to, or whose link line reached its file when its own file didn't.
 */
export function isStub(db: Database, id: string): boolean {
  return (
    statement(
      db,
      `SELECT EXISTS (SELECT 1 FROM blocks WHERE id = @id) AND NOT EXISTS (SELECT 1 FROM placements WHERE parent_id = @id)
         AND NOT EXISTS (SELECT 1 FROM block_tags WHERE block_id = @id) AND NOT EXISTS (SELECT 1 FROM block_properties WHERE block_id = @id)
         AND NOT EXISTS (SELECT 1 FROM trash WHERE block_id = @id)`,
      { pluck: true },
    ).get({ id }) === 1
  )
}

/** A stub the index holds under the node's id given the node's kind and text from its record. The text as the index holds it. */
function fillStub(ctx: Ctx, document: SharedDocument, labelOf: LabelOf, id: string): string {
  const facts = document.facts(id)
  if (facts !== null && facts.kind !== null) setBlockKind(ctx, id, facts.kind, { labels: 'keep' })
  const edited = facts === null || facts.updated === 0 ? undefined : facts.updated
  return updateBlock(ctx, id, document.rowContent(id, labelOf) ?? '', null, { labels: 'keep', ...(edited === undefined ? {} : { at: edited }) }).content
}

/** A place the document lists of a block whose heading stands elsewhere. */
interface LinkPlace {
  parent: string
  block: string
  position: string
}

/**
 * Each of `links` whose block the index holds, placed once every row is made, so that a row's own place stays its
 * oldest, where its heading is written (backlog #2389). A place left out would read as one this person took away, at their next
 * edit of the list. One of a node this index doesn't hold is another member's, and is kept as a private place, and one
 * of a node this person sent to the Trash leaves it there.
 */
function placeLinks(db: Database, document: SharedDocument, links: readonly LinkPlace[]): void {
  const place = statement(
    db,
    `INSERT INTO placements (id, block_id, parent_id, position, created_at)
     SELECT @id, @block, @parent, @position, @now WHERE EXISTS (SELECT 1 FROM blocks WHERE id = @block)
       AND NOT EXISTS (SELECT 1 FROM trash WHERE block_id = @block)
       AND NOT EXISTS (SELECT 1 FROM placements WHERE block_id = @block AND parent_id = @parent)`,
  )
  const now = clockNow()
  const kept = new Set<string>()
  for (const link of links) {
    if (!isPrivateEntry(db, document, { b: link.block, r: 1 })) {
      place.run({ ...link, id: randomUUID(), now })
      continue
    }
    // An entry a merge left twice in a list stands where the first does, as a row's does.
    const key = `${link.parent}:${link.block}`
    if (!kept.has(key)) putPrivate(db, link.parent, link.block, link.position)
    kept.add(key)
  }
}

/**
 * Makes a joined node's rows in the index from its document (D34): the node
 * as the last row of today's page, each row under it in its list's order,
 * then the node's home moved to the Shared node, which leaves a link line on
 * the day, and its room written with the move. The room says whose the node
 * is (`room.theirs`), so it goes in with its rows: no save between the two
 * finds a node of someone else's to write. A row the document marks `r` is a
 * further place of one of the node's rows or of a node that lives elsewhere:
 * it is placed last, and kept as a private place where this index lacks the node (`placeLinks`).
 *
 * A node shared by name lands under the Shared node alone (`how.today`
 * false; docs/plans/network.md, rule 13): it has no place until this person
 * gives it one, and no file until then (`../services/shared-placed.ts`).
 * Where the index holds a stub under the node's id, the stub is filled and
 * no row is made for the node.
 *
 * A node whose room the index holds already was joined or shared on another
 * of this person's computers, and the workspace's document named it here
 * (`shared_rooms`): it is made under the Shared node and given no place on
 * today's page, since its places in the outline are entries of the
 * workspace's document, which wait for the block and are read again once it
 * is made (`NodeHost.placed`).
 *
 * As a large write's steps (`../services/write-line.ts`): a place to pause
 * after each row, which gives how many are made. The rows made, the node
 * first, each with the text the index holds of it. The caller runs it with
 * the guard lifted, in one transaction.
 */
export function* makeRowsSteps(
  ctx: Ctx,
  document: SharedDocument,
  nodeId: string,
  room: SharedRoom,
  how: Landing,
): Generator<number, Map<string, string>, void> {
  const labelOf = labelsOf(ctx.db)
  const named = sharedRoomOf(ctx.db, nodeId) !== null
  const day = (): { parent: string; position: string } => {
    const { dayId } = getOrCreateToday(ctx)
    return { parent: dayId, position: positionAfterLast(ctx.db, dayId) }
  }
  const made = new Map<string, string>()
  const stub = holdsBlock(ctx.db, nodeId)
  if (stub) made.set(nodeId, fillStub(ctx, document, labelOf, nodeId))
  else made.set(nodeId, makeRow(ctx, document, labelOf, { id: nodeId, ...(named || !how.today ? sharedHomePlace(ctx, nodeId) : day()) }))
  const links: LinkPlace[] = []
  // The map grows as the rows are made: each row's children follow the rows before it.
  for (const parent of made.keys()) {
    let last: string | null = null
    for (const entry of document.children(parent)) {
      last = generateKeyBetween(last, null)
      if (entry.r === 1 || !document.has(entry.b) || made.has(entry.b)) {
        links.push({ parent, block: entry.b, position: last })
        continue
      }
      made.set(entry.b, makeRow(ctx, document, labelOf, { id: entry.b, parent, position: last }))
      yield made.size
    }
  }
  placeLinks(ctx.db, document, links)
  // The move has no count of its own: each of its pauses says the rows are made. A stub the workspace's document homed
  // under the Shared node already, after an index built again from the files, is shared already: its rows join it.
  const move = stub && isSharedNode(ctx.db, nodeId) ? fillSharedBlocksSteps(ctx.db) : moveHomeToSharedSteps(ctx, nodeId, room)
  while (move.next().done !== true) yield made.size
  // Once the node's rows are named as its own: every other line is to a node that lives elsewhere.
  fileLines(
    ctx,
    links.map((link) => link.block),
  )
  // A stub was the Library's, and the Library's rule keeps an entry something links to. The node's home is the Shared node now, so the entry goes last.
  if (stub) statement(ctx.db, 'DELETE FROM placements WHERE block_id = ? AND parent_id = ?').run(nodeId, LIBRARY_BLOCK_ID)
  return made
}

/** `makeRowsSteps` in one go, inside one turn of the write line: a node of few rows. */
export function makeRows(ctx: Ctx, document: SharedDocument, nodeId: string, room: SharedRoom, how: Landing): Map<string, string> {
  return ctx.db.transaction(() => runSteps(makeRowsSteps(ctx, document, nodeId, room, how)))()
}

/** A place of a row under its parent, as the index holds it: with no id for a private place. */
interface Place {
  id: string | null
  block_id: string
  position: string
}

/**
 * The rows this index holds of a shared node brought in line with the node's
 * document, list by list, when the document first arrives on a computer that
 * held the node already (docs/plans/shared-node.md, D11, as built): one of
 * the person's other computers, which kept the rows it had when the
 * workspace's document named the node as shared. Where a list reads as the
 * document's, nothing is written, which is every list unless rows were added,
 * taken away or moved on the sharing computer in the stretch of its log this
 * computer took together with the share.
 *
 * In a list that differs: a row the document holds and the index doesn't is
 * made from its record. A row of the node the index holds and the document
 * doesn't was taken away before the share, and goes to the Trash, where the
 * person finds it if this computer had it for another reason. A link line the
 * document doesn't list goes, one it lists is placed, as a private place where
 * the index lacks the node, and the list takes the document's order. The rows made, each with
 * the text the index holds of it. The caller runs it with the guard lifted.
 */
export function settleRows(ctx: Ctx, document: SharedDocument, nodeId: string): Map<string, string> {
  const { db } = ctx
  return db.transaction(() => {
    const labelOf = labelsOf(db)
    const holds = statement(db, 'SELECT 1 FROM blocks WHERE id = ?')
    const made = new Map<string, string>()
    const gone: string[] = []
    const lines: string[] = []
    let wrote = false
    // The document's own rows, the node first: each list's rows join the walk as it is read.
    const own = new Set<string>([nodeId])
    for (const parent of own) {
      // A row under the id of a block held outside the node is refused, and `Rows.check` names it once the node is followed.
      const target = listedUnder(document, parent, own, {
        holds: (id) => holds.get(id) !== undefined,
        refused: (entry) => refuses(db, nodeId, entry),
        lacked: (entry) => isPrivateEntry(db, document, entry),
      })
      const held = heldUnder(db, parent)
      if (held.length === target.length && held.every((place, i) => place.block_id === target[i]?.b)) continue
      wrote = true
      lines.push(...target.filter((row) => row.link && row.private !== true).map((row) => row.b))
      gone.push(...writeListAs(ctx, { document, nodeId, labelOf }, { parent, target, held }, made))
    }
    for (const id of gone) trashBlock(ctx, id)
    if (wrote) {
      fillSharedBlocks(db)
      fileLines(ctx, lines)
      ctx.requestOrgSync()
    }
    return made
  })()
}

/** A row the document lists under a parent: its block, and whether it is a link line there. */
interface Listed {
  b: string
  link: boolean
  /** A line to a node this person doesn't have, kept as a private place. */
  private?: true
}

/** The places under `parent` in order, the private ones beside the others. */
function heldUnder(db: Database, parent: string): Place[] {
  const places = statement(db, 'SELECT id, block_id, position FROM placements WHERE parent_id = ? ORDER BY position, rowid').all(parent) as Place[]
  const privates = privateUnder(db, parent).map((place): Place => ({ id: null, ...place }))
  if (privates.length === 0) return places
  return [...places, ...privates].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
}

/**
 * The rows the document lists under `parent`, each once. The document's own rows there join `own`. A link line to a
 * node this person doesn't have is a private place, and one to a row of the node that isn't here yet is left out.
 */
function listedUnder(
  document: SharedDocument,
  parent: string,
  own: Set<string>,
  index: { holds: (id: string) => boolean; refused: (entry: DocumentEntry) => boolean; lacked: (entry: DocumentEntry) => boolean },
): Listed[] {
  const target: Listed[] = []
  const listed = new Set<string>()
  for (const entry of document.children(parent)) {
    if (listed.has(entry.b) || index.refused(entry)) continue
    if (index.lacked(entry)) {
      listed.add(entry.b)
      target.push({ b: entry.b, link: true, private: true })
      continue
    }
    const link = entry.r === 1 || !document.has(entry.b) || own.has(entry.b)
    if (link && !index.holds(entry.b)) continue
    if (!link) own.add(entry.b)
    listed.add(entry.b)
    target.push({ b: entry.b, link })
  }
  return target
}

/**
 * One list of the index written as the document holds it: `held`, the places under `parent`, brought to `target`.
 * The rows made go into `made`. The rows of the node that the document holds nowhere, for the caller to take to the
 * Trash once every list is written.
 */
function writeListAs(
  ctx: Ctx,
  from: { document: SharedDocument; nodeId: string; labelOf: LabelOf },
  list: { parent: string; target: readonly Listed[]; held: readonly Place[] },
  made: Map<string, string>,
): string[] {
  const { db } = ctx
  const { document, nodeId, labelOf } = from
  const { parent, target, held } = list
  const holds = statement(db, 'SELECT 1 FROM blocks WHERE id = ?')
  const within = statement(db, 'SELECT id FROM placements WHERE block_id = ? AND parent_id IN (SELECT block_id FROM shared_blocks WHERE node_id = ?)', {
    pluck: true,
  })
  const ownHere = statement(db, 'SELECT 1 FROM shared_blocks WHERE block_id = ? AND node_id = ?')
  const unplace = statement(db, 'DELETE FROM placements WHERE id = ?')
  const gone: string[] = []
  const listed = new Set(target.map((row) => row.b))
  for (const place of held) {
    if (listed.has(place.block_id)) continue
    if (place.id === null) {
      dropPrivate(db, parent, place.block_id)
      continue
    }
    // A row of the node the document holds elsewhere moves with that list's write; one it holds nowhere goes to the Trash.
    if (ownHere.get(place.block_id, nodeId) !== undefined && !document.has(place.block_id)) gone.push(place.block_id)
    else unplace.run(place.id)
  }
  const byBlock = new Map(held.map((place) => [place.block_id, place]))
  const keys = generateNKeysBetween(null, null, target.length)
  target.forEach(({ b, link, private: lacked }, i) => {
    const position = present(keys[i])
    const had = byBlock.get(b)
    if (lacked === true) putPrivate(db, parent, b, position)
    else if (had !== undefined && had.id !== null) {
      if (had.position !== position) statement(db, 'UPDATE placements SET position = ? WHERE id = ?').run(position, had.id)
    } else if (holds.get(b) === undefined) {
      made.set(b, makeRow(ctx, document, labelOf, { id: b, parent, position }))
    } else {
      // A row of the node that stood under another of its rows moves here; a link line is added.
      if (!link) for (const id of within.all(b, nodeId) as string[]) unplace.run(id)
      statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(
        randomUUID(),
        b,
        parent,
        position,
        clockNow(),
      )
    }
  })
  return gone
}

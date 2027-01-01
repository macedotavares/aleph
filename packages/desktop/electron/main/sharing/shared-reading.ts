// A shared node's part of the workspace's translator (D1 of docs/plans/shared-node.md,
// `../document/translator.ts`): what a change of the index names among the node's rows,
// read in the document's form. A list the index changed (`touched.ts`) reads as its
// places stand, each row once, a line to a row the node holds elsewhere marked as one.
// A row this computer made in the node gets its record before the list that names it,
// and its own list is read too. A row that left the node, standing in none of its lists
// now, has its record taken out, and the rows under it with it, and so does a row the
// index took away outright (an empty row's Backspace, the undo of an Enter). The entries
// the index can't hold (a line to a block of another member's, a row whose record hasn't
// come, a row it refuses, `refused.ts`) stay in the document's lists, each after the entry it follows (`withWaiting`).
// A node this person doesn't have stands in the index as a private place (docs/plans/private-rows.md), read at its
// position beside the rows. The document says which there are: a private place it doesn't list is never written into it,
// and one the index lacks is given back to the index (`privatesApart`).
//
// The translator writes what this reads into the node's one bucket, as it writes the
// workspace's: the list set by the fewest moves, a moved row's entry stamped with where
// it came from, when and by which device (`../document/list-set.ts`). A row's text is
// the projection's to write (`projection.ts`).

import type { Database } from 'better-sqlite3'
import { roundTrips, type BlockKind, type DocumentEntry, type LabelOf } from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { listIn } from '../document/doc-read.js'
import type { Loro } from '../document/loro.js'
import type { Beside, Reading, Slots, TranslatorPart } from '../document/translator.js'
import type { DocumentChanges } from '../document/triggers.js'
import { hasHome, privateUnder } from '../services/private-places.js'
import { labelsOf } from './projection.js'
import type { Refused } from './refused.js'
import { dropRowIn, putRowIn, type RowRecord, type SharedDocument } from './shared-document.js'

/** A time as the files write it: to the minute. */
const minute = (ms: number): number => Math.floor(ms / 60_000) * 60_000

/** A place of a row under its parent, as the index holds it, out of the Trash. */
export interface Place {
  id: string
  block: string
  position: string
  /** Whether the place is where the node's file writes the row's heading: the row's first place in the node. */
  own: boolean
  /** Whether it is a place kept for a node this person doesn't have (`private_places`), which has no block. */
  private?: true
}

/** What the id of a private place starts with, where the rules of a list name it beside the places of `placements`. */
const PRIVATE = 'private:'

/** The id a private place of `block` under `parent` goes by among the places. */
const privateId = (parent: string, block: string): string => `${PRIVATE}${parent}:${block}`

/** Whether `id` names a private place. */
export const isPrivateId = (id: string): boolean => id.startsWith(PRIVATE)

/** The parent of the private place a list's rules read as `row`. */
export const privateParent = (row: { id: string; block_id: string }): string => row.id.slice(PRIVATE.length, -(row.block_id.length + 1))

/**
 * Whether the document's `entry` is the place of a node this person doesn't have: a line with no record in the
 * document, whose node has no home in the index. A line with a record is a second place of the node's own row, and waits for it.
 */
export function isPrivateEntry(db: Database, document: Pick<SharedDocument, 'has'>, entry: DocumentEntry): boolean {
  return entry.r === 1 && !document.has(entry.b) && !hasHome(db, entry.b)
}

/**
 * Whether the private places under `parent`, a row of the node that the document holds, are others than the ones the
 * document lists there: a line deleted from the file outside Aleph, or one written in it.
 */
export function privatesApart(db: Database, document: Pick<SharedDocument, 'has' | 'children'>, parent: string): boolean {
  if (!document.has(parent)) return false
  const here = new Set(privateUnder(db, parent).map((place) => place.block_id))
  const there = new Set(
    document
      .children(parent)
      .filter((entry) => isPrivateEntry(db, document, entry))
      .map((entry) => entry.b),
  )
  return here.size !== there.size || [...there].some((b) => !here.has(b))
}

/** The index's places under `parent`, out of the Trash, in order, each row once: the private ones at their positions beside the rows. */
export function placesOf(db: Database, node: string, parent: string): Place[] {
  const rows = statement(
    db,
    `SELECT p.id, p.block_id AS block, p.position,
            (SELECT s.node_id FROM shared_blocks s WHERE s.block_id = p.block_id) AS node,
            (SELECT q.id FROM placements q JOIN shared_blocks sq ON sq.block_id = q.parent_id
              WHERE q.block_id = p.block_id AND sq.node_id = @node ORDER BY q.created_at, q.rowid LIMIT 1) AS first
     FROM placements p
     WHERE p.parent_id = @parent AND p.block_id NOT IN (SELECT block_id FROM trash)
     ORDER BY p.position, p.rowid`,
  ).all({ node, parent }) as Array<{ id: string; block: string; position: string; node: string | null; first: string | null }>
  const seen = new Set<string>()
  const places = rows
    .filter((row) => !seen.has(row.block) && seen.add(row.block))
    .map((row): Place => ({ id: row.id, block: row.block, position: row.position, own: row.node === node && row.first === row.id }))
  const privates = privateUnder(db, parent).filter((place) => !seen.has(place.block_id))
  if (privates.length === 0) return places
  for (const { block_id: block, position } of privates) places.push({ id: privateId(parent, block), block, position, own: false, private: true })
  // The sort keeps the order of equals, so a row stands before a private place at its own key, as the list draws them.
  return places.sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
}

/** Whether `parent` is a row of `node`'s, or the node itself, that the index holds. */
export function ofNode(db: Database, node: string, parent: string): boolean {
  if (statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true }).get(parent) === undefined) return false
  return parent === node || sharedNodeOf(db, parent) === node
}

/** The row `id` and each row of the node listed under it, each once: `children` gives a row's list, `has` whether the node holds its record. */
export function* rowsUnder(children: (id: string) => readonly DocumentEntry[], has: (id: string) => boolean, id: string): Generator<string, void, void> {
  const walk = [id]
  const seen = new Set<string>()
  for (let at = walk.pop(); at !== undefined; at = walk.pop()) {
    if (seen.has(at) || !has(at)) continue
    seen.add(at)
    for (const entry of children(at)) if (entry.r !== 1) walk.push(entry.b)
    yield at
  }
}

/** One read's state: the node's document, the index's labels, the lists still to read, and the entries that wait. */
interface Pass {
  doc: Loro.LoroDoc
  labelOf: LabelOf
  holds: (b: string) => boolean
  out: Reading<RowRecord>
  queue: string[]
  /** The entries of the lists read that the index can't hold yet, decided before the translator writes a record. */
  waiting: Set<string>
}

export class SharedReading implements TranslatorPart<RowRecord> {
  /** The rows whose record a translate put, with their text: the projection records them as written. */
  readonly texts: Array<[string, string]> = []

  constructor(
    private readonly db: Database,
    private readonly node: string,
    private readonly document: SharedDocument,
    /** Rows the index lost and the document holds, which a start's check gives back to the index (`translate.ts`). */
    private readonly keeps: (b: string) => boolean = () => false,
    /** The rows this computer refuses, by the parent that lists them (`refused.ts`). */
    private readonly refused: Refused = new Map(),
  ) {}

  read(changes: DocumentChanges, slots: Slots, _beside: Beside | undefined): Reading<RowRecord> {
    const held = statement(this.db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
    const holds = (b: string): boolean => held.get(b) !== undefined
    const waiting = new Set<string>()
    const out: Reading<RowRecord> = {
      records: new Map(),
      projections: new Map(),
      lists: new Map(),
      settings: [],
      waits: (b) => waiting.has(b),
      basis: () => false,
    }
    const pass: Pass = { doc: slots.docFor(this.node, 'list'), labelOf: labelsOf(this.db), holds, out, queue: [...(changes.get('list') ?? [])], waiting }
    for (let parent = pass.queue.shift(); parent !== undefined; parent = pass.queue.shift()) {
      if (!out.lists.has(parent) && ofNode(this.db, this.node, parent)) this.readList(parent, pass)
    }
    return out
  }

  /** One list as the index holds it, the records of the rows this computer made in it, and those of the rows that left the node from it. */
  private readList(parent: string, pass: Pass): void {
    const { db, node, document } = this
    const { doc, out } = pass
    const theirs = listIn(doc, parent)
    const marks = new Map(theirs.map((entry) => [entry.b, entry.r]))
    // Which private places a list the document holds has is the document's to say; one made with its list (a row back from the Trash) is written.
    const places = placesOf(db, node, parent).filter((place) => place.private !== true || marks.has(place.block) || !document.has(parent))
    // Whether an entry is a line is the document's to say for an entry it holds; a place that isn't the row's first in the node is one.
    out.lists.set(
      parent,
      places.map((place): DocumentEntry => {
        const r = marks.has(place.block) ? marks.get(place.block) : place.own ? undefined : 1
        return r === 1 ? { b: place.block, r: 1 } : { b: place.block }
      }),
    )
    this.readMade(places, pass)
    // An entry the index can't hold waits: a line to a block of another member's, a row whose record hasn't come.
    const refused = this.refused.get(parent)
    for (const entry of theirs) {
      const lacks = !pass.holds(entry.b) && (!document.has(entry.b) || this.keeps(entry.b))
      if (lacks || isPrivateEntry(db, document, entry) || (refused?.has(entry.b) === true && sharedNodeOf(db, entry.b) !== node)) pass.waiting.add(entry.b)
    }
    // A row that left the node: its record goes, and the rows under it with theirs.
    const here = new Set(places.map((place) => place.block))
    for (const entry of theirs) {
      if (here.has(entry.b) || entry.r === 1 || pass.waiting.has(entry.b) || !this.left(entry.b, pass)) continue
      for (const at of rowsUnder(
        (id) => listIn(doc, id),
        (id) => document.has(id),
        entry.b,
      ))
        out.records.set(at, null)
    }
  }

  /** The rows this computer made in the node among `places`: their records, and their own lists to read next. */
  private readMade(places: readonly Place[], pass: Pass): void {
    const { out } = pass
    for (const place of places) {
      if (!place.own || this.document.has(place.block) || out.records.has(place.block)) continue
      const record = recordOf(this.db, place.block, pass.labelOf)
      if (record === null) continue
      out.records.set(place.block, record)
      if (record.content !== null) this.texts.push([place.block, record.content])
      pass.queue.push(place.block)
    }
  }

  /**
   * Whether a row the document lists left the node: the index holds it
   * outside the node now, or in the Trash, or took it away outright while its
   * record is here. A row whose record hasn't come is waited for.
   */
  private left(b: string, pass: Pass): boolean {
    if (!pass.holds(b)) return this.document.has(b) && !this.keeps(b)
    return sharedNodeOf(this.db, b) !== this.node
  }

  writeRecord(doc: Loro.LoroDoc, id: string, rec: RowRecord | null): boolean {
    if (rec === null) dropRowIn(doc, id)
    else putRowIn(doc, rec)
    return false
  }
}

/** A row's record as the index holds it; null for a block it doesn't hold. */
function recordOf(db: Database, id: string, labelOf: LabelOf): RowRecord | null {
  const held = statement(db, 'SELECT created_at AS created, updated_at AS updated, kind, content FROM blocks WHERE id = ?').get(id) as
    | { created: number; updated: number; kind: string | null; content: string }
    | undefined
  if (held === undefined) return null
  const kind = held.kind as BlockKind | null
  return { id, created: minute(held.created), updated: minute(held.updated), kind, content: roundTrips(held.content, labelOf, kind) ? held.content : null }
}

// A shared node's rules for a list the workspace's applier writes (D1 of
// docs/plans/shared-node.md, `../document/list-places.ts`). Three are the node's own:
//
// - a row another member made comes in as a gesture makes it, with the guard lifted:
//   its record's kind, its text and the time it was last edited (`rows.ts`, `makeRow`);
// - a row moved between two lists keeps its place's id, so its own rows, its views and
//   its links stay with it;
// - a row that left the node, standing in none of its lists now, goes to this
//   computer's Trash, where it can be brought back; any other place is taken away.
//   A row the person moved out on another of their computers, which a mark in
//   `shared_taken_out` names, leaves the index outright instead, and a row the
//   node lists again, made here or brought out of the Trash, loses its mark.
//
// A line to a node this person doesn't have is kept as a private place, the grey
// "private node" row (docs/plans/private-rows.md): it holds no block, so it comes and
// goes with its entry and never reaches the Trash.
//
// A row this computer holds in its Trash that the document lists again comes back
// there. A row whose id this computer holds outside the node is refused (`refused.ts`).
// The lists of the rows a take makes are written after the list that makes
// them. A member who views keeps a row out of a list under itself: the members who
// edit take such a move back (`../document/repairs.ts`), and the index of one who views
// never holds the loop meanwhile.

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { generateNKeysBetween, now as clockNow, present, type DocumentEntry, type LabelOf } from '@aleph/shared'
import { isTakenOut, sharedNodeOf, unmarkTakenOut } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import type { ListInto, ListRead, ListRules, PlaceRow } from '../document/list-places.js'
import type { Ctx } from '../services/context.js'
import { removePlacement } from '../services/placement-edits.js'
import { dropPrivate, putPrivate } from '../services/private-places.js'
import { dropTakenOut } from '../services/taken-out.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { labelsOf } from './projection.js'
import { fileLines, heldOutside, refuses, type Refused } from './refused.js'
import { makeRow } from './rows.js'
import type { SharedDocument } from './shared-document.js'
import { isPrivateEntry, isPrivateId, ofNode, placesOf, privateParent, type Place } from './shared-reading.js'

/** `entries` each once, the first of a block kept. */
function once(entries: readonly DocumentEntry[]): DocumentEntry[] {
  const seen = new Set<string>()
  return entries.filter((entry) => !seen.has(entry.b) && seen.add(entry.b))
}

/** What a take's lists wrote beside the places: the rows made, their texts, the rows whose text the projection writes, the rows sent to the Trash. */
export interface ListsWrote {
  made: string[]
  texts: Array<[string, string]>
  shown: string[]
  trashed: string[]
  wrote: boolean
}

export class SharedLists implements ListRules {
  /** The places the take's lists let go of, by row: a row that arrives in another list takes its place with it. */
  private readonly leaving = new Map<string, Place[]>()
  /** What the take wrote so far: read and cleared by `taken`. */
  private wrote: ListsWrote = { made: [], texts: [], shown: [], trashed: [], wrote: false }
  private labelOf: LabelOf = () => ''

  constructor(
    private readonly ctx: () => Ctx,
    private readonly node: string,
    private readonly document: SharedDocument,
    /** Whether this person edits the node: a member who views keeps a loop out of the index. */
    private readonly writes: () => boolean,
    /** The rows refused, by their parent: each list read says its own. */
    private readonly refused: Refused = new Map(),
  ) {}

  private get db(): Database {
    return this.ctx().db
  }

  /** What the take's lists wrote beside the places, since the last call. */
  taken(): ListsWrote {
    const wrote = this.wrote
    this.wrote = { made: [], texts: [], shown: [], trashed: [], wrote: false }
    return wrote
  }

  private holds(b: string): boolean {
    return statement(this.db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true }).get(b) !== undefined
  }

  /**
   * Whether `parent`'s list is the node's to write: a row of the node the
   * index holds, whose record the document holds. The rows under a row
   * that left the node leave with it, by the Trash.
   */
  private ours(parent: string): boolean {
    return ofNode(this.db, this.node, parent) && (parent === this.node || this.document.has(parent))
  }

  /** The places each list lets go of, read before any is written; the lists in an order where a list that makes a row comes before the row's own. */
  begin(lists: Iterable<string>): string[] {
    const { db, node, document } = this
    const named = [...lists]
    this.leaving.clear()
    this.labelOf = labelsOf(db)
    for (const parent of named) {
      if (!this.ours(parent)) continue
      const places = placesOf(db, node, parent)
      const want = new Set(document.children(parent).map((entry) => entry.b))
      for (const place of places)
        if (place.private !== true && !want.has(place.block)) this.leaving.set(place.block, [...(this.leaving.get(place.block) ?? []), place])
    }
    return this.inOrder(named)
  }

  /** Each named list after the named list that lists its row, where it has one. */
  private inOrder(named: readonly string[]): string[] {
    const set = new Set(named)
    const holder = new Map<string, string>()
    for (const parent of named) for (const entry of this.document.children(parent)) if (set.has(entry.b) && entry.b !== parent) holder.set(entry.b, parent)
    const out: string[] = []
    const done = new Set<string>()
    for (const parent of named) {
      const chain: string[] = []
      for (let at: string | undefined = parent; at !== undefined && !done.has(at); at = holder.get(at)) {
        done.add(at)
        chain.push(at)
      }
      out.push(...chain.reverse())
    }
    return out
  }

  read(parent: string, entries: readonly DocumentEntry[], into: ListInto): ListRead | 'same' | 'waiting' {
    const { db, node, document } = this
    if (!this.ours(parent)) {
      // A row of the node the index doesn't hold yet, or refuses: its rows wait for it.
      const waits = !this.holds(parent) || heldOutside(db, node, parent)
      if (parent === node || !waits || !document.has(parent) || entries.length === 0) return 'same'
      for (const entry of entries) into.awaited.add(entry.b)
      return 'waiting'
    }
    const places = placesOf(db, node, parent)
    const { target, waiting } = this.targetOf(parent, entries, into.awaited)
    const marks = new Map(target.map((entry) => [entry.b, entry.r]))
    const visible = places.map((place): DocumentEntry => {
      const r = marks.has(place.block) ? marks.get(place.block) : place.own ? undefined : 1
      return r === 1 ? { b: place.block, r: 1 } : { b: place.block }
    })
    const shown = new Set(visible.map((entry) => entry.b))
    const kept = this.writes() ? target : this.outOfLoops(parent, target, shown)
    if (kept.length === visible.length && kept.every((entry, i) => entry.b === visible[i]?.b)) return waiting ? 'waiting' : 'same'
    const placed = statement(db, 'SELECT id, block_id, position, 0 AS is_reference FROM placements WHERE parent_id = ?').all(parent) as PlaceRow[]
    const privates = places
      .filter((place) => place.private === true)
      .map(({ id, block, position }): PlaceRow => ({ id, block_id: block, position, is_reference: 1 }))
    return { pid: parent, target: kept, visible, rows: [...privates, ...placed], stays: new Set(), waiting }
  }

  /**
   * The document's entries the index takes, each block once: a row whose
   * record is here is made, a line to a node this person doesn't have is a
   * private place, and a row whose record hasn't come waits, in `awaited`, as
   * one refused does and a second place of a row that isn't made yet.
   */
  private targetOf(parent: string, entries: readonly DocumentEntry[], awaited: Set<string>): { target: DocumentEntry[]; waiting: boolean } {
    let waiting = false
    const target: DocumentEntry[] = []
    const refused = new Set<string>()
    for (const entry of once(entries)) {
      // A row comes with its record; a line with a record is another place of a row of the node's, which the index makes first.
      const comes = entry.r === 1 ? !this.document.has(entry.b) : this.document.has(entry.b)
      if (refuses(this.db, this.node, entry)) {
        waiting = true
        refused.add(entry.b)
      } else if (this.holds(entry.b) || comes) target.push(entry.r === 1 ? { b: entry.b, r: 1 } : { b: entry.b })
      else {
        waiting = true
        awaited.add(entry.b)
      }
    }
    if (refused.size > 0) this.refused.set(parent, refused)
    else this.refused.delete(parent)
    return { target, waiting }
  }

  /** For a member who views: a row that would come in under itself is kept out. */
  private outOfLoops(parent: string, target: DocumentEntry[], shown: ReadonlySet<string>): DocumentEntry[] {
    const above = statement(
      this.db,
      `WITH RECURSIVE up(id) AS (
         SELECT @parent
         UNION SELECT p.parent_id FROM up JOIN placements p ON p.block_id = up.id WHERE p.parent_id IS NOT NULL)
       SELECT 1 FROM up WHERE id = @block`,
    )
    return target.filter((entry) => shown.has(entry.b) || entry.r === 1 || above.get({ parent, block: entry.b }) === undefined)
  }

  leave(row: PlaceRow): void {
    if (isPrivateId(row.id)) {
      dropPrivate(this.db, privateParent(row), row.block_id)
      this.wrote.wrote = true
    }
    // Any other place a list lets go of was read by `begin`: a row that arrives elsewhere takes it, and `end` lets go of the rest.
  }

  arrive(pid: string | null, entry: DocumentEntry, position: string, had: PlaceRow | undefined): void {
    const { db, document } = this
    const parent = present(pid)
    this.wrote.wrote = true
    if (isPrivateEntry(db, document, entry)) {
      putPrivate(db, parent, entry.b, position)
      return
    }
    const spare = this.leaving.get(entry.b)?.shift()
    if (spare !== undefined) {
      statement(db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?').run(parent, position, spare.id)
      return
    }
    if (!this.holds(entry.b)) {
      this.wrote.texts.push([entry.b, makeRow(this.ctx(), document, this.labelOf, { id: entry.b, parent, position })])
      this.wrote.made.push(entry.b)
      this.takenBack(entry.b)
      return
    }
    // A row this computer holds in its Trash comes back where the document lists it, and its own list is read next.
    if (statement(db, 'SELECT 1 FROM trash WHERE block_id = ? AND root_id IS NULL').get(entry.b) !== undefined) {
      restoreBlock(this.ctx(), entry.b)
      this.wrote.made.push(entry.b)
      this.takenBack(entry.b)
    }
    const place =
      had?.id ?? (statement(db, 'SELECT id FROM placements WHERE block_id = ? AND parent_id = ?', { pluck: true }).get(entry.b, parent) as string | undefined)
    if (place === undefined)
      statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)').run(
        randomUUID(),
        entry.b,
        parent,
        position,
        clockNow(),
      )
    else statement(db, 'UPDATE placements SET position = ? WHERE id = ?').run(position, place)
    if (entry.r === 1) fileLines(this.ctx(), [entry.b])
    if (document.has(entry.b)) this.wrote.shown.push(entry.b)
  }

  /**
   * The node took the row `block` back, made here or brought out of the Trash because a list of the node names it
   * again: a mark that the person moved it out (`shared_taken_out`) no longer stands, and its delete reaches their
   * other computers by the workspace's document. A row the index holds live keeps its mark, since the mark can arrive
   * before the node's document drops the row (docs/plans/moved-out-row.md, 6.6).
   */
  private takenBack(block: string): void {
    unmarkTakenOut(this.db, this.node, block)
  }

  keep(row: PlaceRow, position: string): void {
    if (row.position === position) return
    if (isPrivateId(row.id)) putPrivate(this.db, privateParent(row), row.block_id, position)
    else statement(this.db, 'UPDATE placements SET position = ? WHERE id = ?').run(position, row.id)
    this.wrote.wrote = true
  }

  /** Every entry of the list at a new key: keys that stand out of order, as two places given one key do, leave no room between them. */
  whole(read: ListRead, byBlock: ReadonlyMap<string, PlaceRow>): void {
    const shown = new Set(read.visible.map((entry) => entry.b))
    const keys = generateNKeysBetween(null, null, read.target.length)
    read.target.forEach((entry, i) => {
      const had = byBlock.get(entry.b)
      if (had !== undefined && shown.has(entry.b)) this.keep(had, present(keys[i]))
      else this.arrive(read.pid, entry, present(keys[i]), had)
    })
  }

  after(): void {
    // A shared node's list needs nothing once written: its order is the document's.
  }

  /** The places no list took: each let go of. */
  end(): void {
    for (const [block, places] of this.leaving) for (const place of places) this.letGo(block, place)
    this.leaving.clear()
    if (this.wrote.wrote) this.ctx().requestOrgSync()
  }

  /**
   * A place no list took: a row of the node that stands nowhere in it now
   * left it, and goes to this computer's Trash; any other place is taken away.
   */
  private letGo(block: string, place: Place): void {
    const { db, node } = this
    if (statement(db, 'SELECT 1 FROM placements WHERE id = ?').get(place.id) === undefined) return
    this.wrote.wrote = true
    const elsewhere = statement(
      db,
      `SELECT 1 FROM placements p JOIN shared_blocks s ON s.block_id = p.parent_id
       WHERE p.block_id = ? AND s.node_id = ? AND p.id != ? AND p.block_id NOT IN (SELECT block_id FROM trash)`,
    ).get(block, node, place.id)
    if (place.own && elsewhere === undefined && sharedNodeOf(db, block) === node) {
      // A row the person moved out on another computer of theirs took ids of its own there: its old ids leave this
      // index outright (docs/plans/moved-out-row.md, 6.6).
      if (isTakenOut(db, node, block)) {
        dropTakenOut(db, node, block)
        return
      }
      trashBlock(this.ctx(), block)
      this.wrote.trashed.push(block)
      return
    }
    removePlacement(this.ctx(), place.id)
  }
}

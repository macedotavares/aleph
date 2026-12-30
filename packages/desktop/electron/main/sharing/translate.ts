// A shared node's rows kept in step between the index and the node's
// document (docs/plans/shared-node.md, SN2 step 2, D1, D5): a row made, moved
// or sent to the Trash on this computer is written into the document, and a
// row another member made, moved or took away is written into the index, and
// through it into the node's file.
//
// The index names the lists a gesture changed (`touched.ts`), and an import
// names the lists it changed (`SharedDocument.structureTaken`). Each named
// list is read three ways: as the index holds it now, as the document holds
// it now, and as the index last held it when the two agreed (`listed`). What
// the index changed since then goes into the document, and what the document
// changed goes into the index (`mergeList`, the workspace's own three-way
// merge). Comparing the index with the document alone would take away a row
// another member added a moment ago, which the index hasn't been given yet.
//
// A row new to the node gets its record before the list that names it. A row
// that left a list and stands in no other left the node: its record goes, and
// with it the rows under it, and for the other members it goes to the Trash,
// where their own copy stays. A row moved between two lists keeps its place's
// id in the index, and its entry says where it came from, when and by which
// device, as the workspace's entries do: of two members moving one row at
// once, the later move stays (`entryOutranks`) and every member's computer
// takes the other entry out. A move that would put a row under itself is
// taken out the same way.
//
// A member who can only view writes nothing into the document: the index
// follows it.
//
// The rules this loop shares with the workspace's document are the
// workspace's own functions, each written once: a list set by the fewest
// moves (`setList`), a move's stamp (`movedEntry`), the entries an index
// can't hold kept in their list (`withWaiting`), the three-way merge
// (`mergeList`) and which of two moves stays (`entryOutranks`). The loop
// around them is this file's. The workspace's translator writes the index
// into the document one way, which holds because a take lands whole before
// the next write is read (`../document/document.ts`, `take`). A shared node's
// document takes a member's change the moment the relay brings it, and the
// index takes it a turn later, so each list is read three ways here
// (macedotavares/aleph-backlog#2219).

import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import {
  entryOrigin,
  entryOutranks,
  generateNKeysBetween,
  now as clockNow,
  present,
  roundTrips,
  type BlockKind,
  type DocumentEntry,
  type LabelOf,
} from '@aleph/shared'
import { sharedNodeOf } from '../db/shared-rows.js'
import { statement } from '../db/statements.js'
import { mergeList } from '../document/three-way.js'
import { movedEntry, withWaiting } from '../document/translator.js'
import type { Ctx } from '../services/context.js'
import { removePlacement } from '../services/placement-edits.js'
import { asSharing } from '../services/shared-guard.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import { labelsOf, nextTask, recordWritten, type ProjectionHost } from './projection.js'
import { makeRow } from './rows.js'
import type { RowRecord } from './shared-document.js'

/** How long a check of a node's lists runs before the event loop turns, ms. */
const CHECK_MS = 8

/** The passes one settle runs at most: each pass after the first reads the lists of the rows the one before made. */
const PASSES = 64

/** A time as the files write it: to the minute. */
const minute = (ms: number): number => Math.floor(ms / 60_000) * 60_000

/** What the projection reads of its host, and what the rows need beside. */
export interface RowsHost extends Pick<ProjectionHost, 'ctx' | 'node' | 'document' | 'passing' | 'asNoWindow' | 'announce' | 'merged' | 'wait'> {
  /** This device's key, which a move's entry names. */
  device: string
  clock: () => number
  /** Whether this person edits the node: a member who views writes nothing into the document. */
  writes: () => boolean
  /** Rows whose text the index may hold otherwise than the document: the projection writes them. */
  texts: (ids: string[]) => void
  /** Runs `task` on the node's own line, after everything queued before it: nothing else reaches the document meanwhile. */
  line: (task: () => Promise<void>) => void
}

/** A place of a row under its parent, as the index holds it, out of the Trash. */
interface Place {
  id: string
  block: string
  position: string
  /** Whether the place is where the node's file writes the row's heading. */
  own: boolean
}

/** One list as a pass reads it and decides it. */
interface Plan {
  parent: string
  /** The document's list, whole. */
  theirs: DocumentEntry[]
  /** The index's places, in order. */
  places: Place[]
  /** The list as the index last held it, less what this index can't hold. */
  base: DocumentEntry[]
  /** The list both sides take, less what this index can't hold. */
  merged: DocumentEntry[]
  /** The document's entries this index can't hold: a line to a block of another member's, a row whose record hasn't come. */
  apart: Set<string>
}

const blocksOf = (entries: readonly DocumentEntry[]): string[] => entries.map((entry) => entry.b)
const sameBlocks = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, i) => id === b[i])

/** `entries` each once, the first of a block kept. */
function once(entries: readonly DocumentEntry[]): DocumentEntry[] {
  const seen = new Set<string>()
  return entries.filter((entry) => !seen.has(entry.b) && seen.add(entry.b))
}

export class Rows {
  /** The rows whose list changed, in the index or in the document, since the last pass. */
  private readonly named = new Set<string>()
  /** The rows the document lists whose record hasn't come, each with the row that lists it. */
  private readonly awaited = new Map<string, string>()
  private cancel: (() => void) | null = null
  private stopped = false

  constructor(private readonly host: RowsHost) {}

  /** Lists changed, and records came or went: settled at the event loop's next turn. */
  mark(lists: Iterable<string>, rows: Iterable<string> = []): void {
    for (const id of lists) this.named.add(id)
    for (const id of rows) {
      const parent = this.awaited.get(id)
      if (parent !== undefined) this.named.add(parent)
    }
    if (this.named.size > 0) this.soon()
  }

  private soon(): void {
    if (this.stopped || this.cancel !== null) return
    this.cancel = this.host.wait(0, () => {
      this.cancel = null
      this.host.line(() => this.settle())
    })
  }

  /** Whether lists wait for their pass. */
  get waiting(): boolean {
    return this.named.size > 0
  }

  /** Settles the named lists now, in a turn of the write line. Resolves once the index and the document hold them alike. */
  async settle(): Promise<void> {
    this.cancel?.()
    this.cancel = null
    if (this.named.size === 0) return
    const ctx = this.host.ctx()
    const run = (): boolean => this.host.asNoWindow(() => this.passes())
    const wrote = ctx.line === undefined ? run() : await ctx.line.turn(run)
    if (wrote) this.host.announce()
  }

  /**
   * Every list of the node compared, at a start and after a reload: the ones
   * that read otherwise in the index, in the document or as last kept are
   * settled. It reads in slices of `CHECK_MS`, on the node's own line. A node
   * shared before lists travelled has none kept: its index is read as the
   * document says, once, and every list is kept from then on.
   */
  async check(): Promise<void> {
    const { document, node } = this.host
    const db = (): Database => this.host.ctx().db
    const parents = new Set<string>(document.parents())
    const held = statement(db(), 'SELECT DISTINCT p.parent_id FROM placements p JOIN shared_blocks s ON s.block_id = p.parent_id WHERE s.node_id = ?', {
      pluck: true,
    }).all(node) as string[]
    for (const id of held) parents.add(id)
    let began = performance.now()
    for (const parent of parents) {
      const plan = this.read(db(), parent, new Set())
      if (
        plan !== null &&
        !(
          sameBlocks(blocksOf(plan.merged), blocksOf(plan.base)) &&
          sameBlocks(
            plan.places.map((place) => place.block),
            blocksOf(plan.base),
          )
        )
      )
        this.named.add(parent)
      if (performance.now() - began < CHECK_MS) continue
      await nextTask()
      if (this.stopped) return
      began = performance.now()
    }
    await this.settle()
    if (!document.listsKept) document.keepLists()
  }

  /** Passes until no list is named: the lists of the rows a pass made are read by the next. Whether the index was written. */
  private passes(): boolean {
    let wrote = false
    for (let i = 0; i < PASSES && this.named.size > 0; i++) wrote = this.pass() || wrote
    return wrote
  }

  /** The index's places under `parent`, out of the Trash, in order. */
  private places(db: Database, parent: string): Place[] {
    const { node } = this.host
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
    return rows
      .filter((row) => !seen.has(row.block) && seen.add(row.block))
      .map((row) => ({ id: row.id, block: row.block, position: row.position, own: row.node === node && row.first === row.id }))
  }

  /**
   * One list read three ways and decided. Null for a row that isn't the
   * node's on both sides: one that left has its fate decided in the list
   * that held it. `coming` are the rows whose record this pass writes.
   */
  private read(db: Database, parent: string, coming: ReadonlySet<string>): Plan | null {
    const { document, node } = this.host
    if (!(document.has(parent) || coming.has(parent)) || sharedNodeOf(db, parent) !== node) return null
    const holds = statement(db, 'SELECT 1 FROM blocks WHERE id = ?')
    const theirs = once(document.children(parent))
    const places = this.places(db, parent)
    const here = new Set(places.map((place) => place.block))
    const apart = new Set<string>()
    for (const entry of theirs) {
      if (here.has(entry.b) || holds.get(entry.b) !== undefined) continue
      // A row whose record is here is made; a line to a block of another member's, or a row whose record hasn't come, is left out.
      if (entry.r === 1 || !document.has(entry.b)) apart.add(entry.b)
      if (entry.r !== 1 && !document.has(entry.b)) this.awaited.set(entry.b, parent)
    }
    const held = theirs.filter((entry) => !apart.has(entry.b))
    const marks = new Map(held.map((entry) => [entry.b, entry.r]))
    // Whether an entry is a link line is the document's to say for an entry it holds: the three-way merge compares the rows alone.
    const mine: DocumentEntry[] = places.map((place) => {
      const r = marks.has(place.block) ? marks.get(place.block) : place.own ? undefined : (1 as const)
      return r === 1 ? { b: place.block, r: 1 } : { b: place.block }
    })
    const plain = (entries: readonly DocumentEntry[]): DocumentEntry[] =>
      entries.map((entry) => {
        const r = marks.has(entry.b) ? marks.get(entry.b) : entry.r
        const { r: _mark, ...rest } = entry
        return r === 1 ? { ...rest, r: 1 } : rest
      })
    const kept = document.listed(parent)
    // A member who views, and a node whose lists were never kept, take the document's list as it stands.
    const base = !this.host.writes() || (kept === null && !document.listsKept) ? mine : plain(once(kept ?? []).filter((entry) => !apart.has(entry.b)))
    return { parent, theirs, places, base, merged: mergeList(base, mine, held), apart }
  }

  /** A row's record as the index holds it; null for a block it doesn't hold. */
  private recordOf(db: Database, id: string, labelOf: LabelOf): RowRecord | null {
    const held = statement(db, 'SELECT created_at AS created, updated_at AS updated, kind, content FROM blocks WHERE id = ?').get(id) as
      | { created: number; updated: number; kind: string | null; content: string }
      | undefined
    if (held === undefined) return null
    const kind = held.kind as BlockKind | null
    return { id, created: minute(held.created), updated: minute(held.updated), kind, content: roundTrips(held.content, labelOf, kind) ? held.content : null }
  }

  /** Each named list read, and the list of each row this computer made, which the document has no record of yet (`coming`). */
  private readNamed(db: Database): { plans: Map<string, Plan>; coming: Set<string> } {
    const { document } = this.host
    const writes = this.host.writes()
    const plans = new Map<string, Plan>()
    const coming = new Set<string>()
    const queue = [...this.named]
    this.named.clear()
    for (let parent = queue.shift(); parent !== undefined; parent = queue.shift()) {
      const plan = plans.has(parent) ? null : this.read(db, parent, coming)
      if (plan === null) continue
      plans.set(parent, plan)
      if (!writes) continue
      const was = new Set(blocksOf(plan.base))
      const made = plan.places.filter((place) => place.own && !was.has(place.block) && !document.has(place.block) && !coming.has(place.block))
      for (const place of made) {
        coming.add(place.block)
        queue.push(place.block)
      }
    }
    return { plans, coming }
  }

  /** One pass over the named lists: read, then the document's writes, then the index's, then each list kept as both hold it. */
  private pass(): boolean {
    const { document } = this.host
    const ctx = this.host.ctx()
    const labelOf = labelsOf(ctx.db)
    const before = document.version()
    const { plans, coming } = this.readNamed(ctx.db)

    // Where each row this computer took out of a list stood, for the entry of the list it went into.
    const leftFrom = new Map<string, { parent: string; entry: DocumentEntry }>()
    const standing = new Set<string>()
    for (const plan of plans.values()) {
      const here = new Set(plan.places.map((place) => place.block))
      for (const id of here) standing.add(id)
      for (const entry of plan.base) if (!here.has(entry.b)) leftFrom.set(entry.b, { parent: plan.parent, entry })
    }

    const texts: Array<[string, string]> = []
    if (this.host.writes()) this.intoDocument(ctx.db, labelOf, { plans, coming, leftFrom, standing }, texts)
    const index = this.intoIndex(ctx, labelOf, plans, texts)

    document.transaction(() => {
      for (const plan of plans.values()) document.setListed(plan.parent, document.children(plan.parent))
    })
    if (texts.length > 0) recordWritten(document, texts, false)
    if (index.texts.length > 0) this.host.texts(index.texts)
    for (const id of index.made) this.named.add(id)
    if (document.gainedSince(before)) this.host.merged([document.peer], document.updatesSince(before))
    return index.wrote
  }

  /** What this computer changed, written into the document: the records of the rows it made, each list it changed, and the rows that left gone. */
  private intoDocument(
    db: Database,
    labelOf: LabelOf,
    read: {
      plans: ReadonlyMap<string, Plan>
      coming: ReadonlySet<string>
      leftFrom: ReadonlyMap<string, { parent: string; entry: DocumentEntry }>
      standing: ReadonlySet<string>
    },
    texts: Array<[string, string]>,
  ): void {
    const { document, node, device } = this.host
    const { plans, coming, leftFrom, standing } = read
    for (const id of coming) {
      const record = this.recordOf(db, id, labelOf)
      if (record === null || !document.putRow(record)) continue
      if (record.content !== null) texts.push([id, record.content])
    }
    const stamp = { t: this.host.clock(), p: device }
    const moved = (b: string): Partial<DocumentEntry> | null => {
      const left = leftFrom.get(b)
      return left === undefined ? null : movedEntry({ parent: left.parent, origin: entryOrigin(left.entry, left.parent) }, stamp)
    }
    for (const plan of plans.values()) {
      const held = plan.theirs.filter((entry) => !plan.apart.has(entry.b))
      if (sameBlocks(blocksOf(plan.merged), blocksOf(held))) continue
      // The entries this index can't hold stay in the document's list, each after the entry it follows there.
      document.setChildren(
        plan.parent,
        withWaiting(plan.theirs, plan.merged, (b) => plan.apart.has(b)),
        moved,
      )
    }
    // A row this computer took out of a list, which stands in none of the node's now, left the node: its record goes, and the rows under it.
    for (const id of leftFrom.keys()) {
      if (standing.has(id) || sharedNodeOf(db, id) === node) continue
      this.dropUnder(id)
      this.forget(id)
    }
  }

  /** The row `id` and each row of the node listed under it, each once. `below` gives a row's list, or null where the walk stops. */
  private *under(id: string, below: (at: string) => DocumentEntry[] | null): Generator<string, void, void> {
    const walk = [id]
    const seen = new Set<string>()
    for (let at = walk.pop(); at !== undefined; at = walk.pop()) {
      const entries = seen.has(at) ? null : below(at)
      seen.add(at)
      if (entries === null) continue
      for (const entry of entries) if (entry.r !== 1) walk.push(entry.b)
      yield at
    }
  }

  /** Takes the row `id` out of the document, and each row of the node the document lists under it. */
  private dropUnder(id: string): void {
    const { document } = this.host
    for (const at of this.under(id, (row) => (document.has(row) ? document.children(row) : null))) document.dropRow(at)
  }

  /**
   * Lets go of the lists kept for the row `id` and the rows under it, once it
   * left the node: a row that comes back is read as new, with what stands under it then.
   */
  private forget(id: string): void {
    const { document } = this.host
    const kept = (row: string): DocumentEntry[] | null => {
      const list = document.listed(row)
      return list === null || list.length === 0 ? null : list
    }
    for (const at of this.under(id, kept)) document.setListed(at, [])
  }

  /**
   * What the document changed, written into the index, in one transaction
   * with the guard lifted: rows made, moved, brought back from the Trash and
   * sent to it, and each list's order. The rows made or brought back, the rows whose text the
   * index may hold otherwise than the document, and whether anything was written.
   */
  private intoIndex(
    ctx: Ctx,
    labelOf: LabelOf,
    plans: ReadonlyMap<string, Plan>,
    texts: Array<[string, string]>,
  ): { wrote: boolean; made: string[]; texts: string[] } {
    const out = { wrote: false, made: [] as string[], texts: [] as string[] }
    const differing = [...plans.values()].filter(
      (plan) =>
        !sameBlocks(
          blocksOf(plan.merged),
          plan.places.map((place) => place.block),
        ),
    )
    if (differing.length === 0) return out
    const { db } = ctx
    const run = (): void => {
      // The places the lists let go of, by row: a row that arrives in another list takes its place with it.
      const leaving = new Map<string, Place[]>()
      for (const plan of differing) {
        const stays = new Set(blocksOf(plan.merged))
        for (const place of plan.places) if (!stays.has(place.block)) leaving.set(place.block, [...(leaving.get(place.block) ?? []), place])
      }
      for (const plan of differing) this.writeList(ctx, labelOf, plan, { leaving, out, texts })
      for (const [block, places] of leaving) for (const place of places) this.letGo(ctx, block, place)
      ctx.requestOrgSync()
    }
    asSharing(db, () => {
      this.host.passing(() => {
        db.transaction(run)()
      })
    })
    out.wrote = true
    return out
  }

  /**
   * Whether the entry `entry`, which the document lists under `parent`, loses
   * to where the row stands in the index: under itself there, or in another
   * list of the node whose entry outranks it. The entry that loses is taken
   * out of the document by every member's computer alike. A row that stands
   * elsewhere and loses its place there has that place let go.
   */
  private loses(db: Database, parent: string, entry: DocumentEntry, leaving: Map<string, Place[]>): boolean {
    const { document, node } = this.host
    const repair = (list: string): void => {
      if (!this.host.writes()) return
      document.setChildren(
        list,
        document.children(list).filter((held) => held.b !== entry.b),
        () => null,
      )
    }
    const above = statement(
      db,
      `WITH RECURSIVE up(id) AS (
         SELECT @parent
         UNION SELECT p.parent_id FROM up JOIN placements p ON p.block_id = up.id WHERE p.parent_id IS NOT NULL)
       SELECT 1 FROM up WHERE id = @block`,
    )
    if (above.get({ parent, block: entry.b }) !== undefined) {
      repair(parent)
      return true
    }
    const others = statement(
      db,
      `SELECT p.id, p.parent_id AS parent, p.position FROM placements p JOIN shared_blocks s ON s.block_id = p.parent_id
       WHERE p.block_id = ? AND s.node_id = ? AND p.parent_id != ? AND p.block_id NOT IN (SELECT block_id FROM trash)`,
    ).all(entry.b, node, parent) as Array<{ id: string; parent: string; position: string }>
    for (const other of others) {
      if ((leaving.get(entry.b) ?? []).some((place) => place.id === other.id)) continue
      const rival = document.children(other.parent).find((held) => held.b === entry.b && held.r !== 1)
      if (rival === undefined) continue
      const wins = entryOutranks(entry, rival) || (!entryOutranks(rival, entry) && parent > other.parent)
      if (!wins) {
        repair(parent)
        return true
      }
      repair(other.parent)
      document.setListed(other.parent, document.children(other.parent))
      leaving.set(entry.b, [...(leaving.get(entry.b) ?? []), { id: other.id, block: entry.b, position: other.position, own: true }])
    }
    return false
  }

  /** One list of the index written as `plan.merged`: the rows that arrive placed, and the stretch that differs given its keys. */
  private writeList(
    ctx: Ctx,
    labelOf: LabelOf,
    plan: Plan,
    into: { leaving: Map<string, Place[]>; out: { made: string[]; texts: string[] }; texts: Array<[string, string]> },
  ): void {
    const { leaving, out, texts } = into
    const { db } = ctx
    const { document } = this.host
    const { parent, places } = plan
    const here = new Map(places.map((place) => [place.block, place]))
    const target = plan.merged.filter((entry) => here.has(entry.b) || entry.r === 1 || !document.has(entry.b) || !this.loses(db, parent, entry, leaving))
    const staying = places.filter((place) => target.some((entry) => entry.b === place.block))
    // The stretch that differs: the rows before it and after it keep their keys.
    let start = 0
    while (start < staying.length && start < target.length && staying[start]?.block === target[start]?.b) start++
    let end = 0
    while (end < staying.length - start && end < target.length - start && staying[staying.length - 1 - end]?.block === target[target.length - 1 - end]?.b) end++
    const middle = target.slice(start, target.length - end)
    const lo = start > 0 ? present(staying[start - 1]).position : null
    const hi = end > 0 ? present(staying[staying.length - end]).position : null
    let keys: string[]
    let rows = middle
    try {
      keys = generateNKeysBetween(lo, hi, middle.length)
    } catch {
      // why: keys that stand out of order, as two places given one key do, leave no room between them: the whole list takes new ones.
      rows = target
      keys = generateNKeysBetween(null, null, target.length)
    }
    const setPosition = statement(db, 'UPDATE placements SET position = ? WHERE id = ?')
    const move = statement(db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
    const insert = statement(db, 'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, ?)')
    const holds = statement(db, 'SELECT 1 FROM blocks WHERE id = ?')
    const trashed = statement(db, 'SELECT 1 FROM trash WHERE block_id = ? AND root_id IS NULL')
    const placedHere = statement(db, 'SELECT id FROM placements WHERE block_id = ? AND parent_id = ?', { pluck: true })
    rows.forEach((entry, i) => {
      const position = present(keys[i])
      const had = here.get(entry.b)
      if (had !== undefined) {
        if (had.position !== position) setPosition.run(position, had.id)
        return
      }
      const spare = leaving.get(entry.b)?.shift()
      if (spare !== undefined) {
        move.run(parent, position, spare.id)
        return
      }
      if (holds.get(entry.b) === undefined) {
        texts.push([entry.b, makeRow(ctx, document, labelOf, { id: entry.b, parent, position })])
        out.made.push(entry.b)
        return
      }
      // A row this computer holds in its Trash comes back where the document lists it, and its own list is read next.
      if (trashed.get(entry.b) !== undefined) {
        restoreBlock(ctx, entry.b)
        out.made.push(entry.b)
      }
      const place = placedHere.get(entry.b, parent) as string | undefined
      if (place === undefined) insert.run(randomUUID(), entry.b, parent, position, clockNow())
      else setPosition.run(position, place)
      if (document.has(entry.b)) out.texts.push(entry.b)
    })
  }

  /**
   * A place no list took: a row of the node that stands nowhere in it now
   * left it, and goes to this computer's Trash; any other place is taken away.
   */
  private letGo(ctx: Ctx, block: string, place: Place): void {
    const { db } = ctx
    const { node } = this.host
    if (statement(db, 'SELECT 1 FROM placements WHERE id = ?').get(place.id) === undefined) return
    const elsewhere = statement(
      db,
      `SELECT 1 FROM placements p JOIN shared_blocks s ON s.block_id = p.parent_id
       WHERE p.block_id = ? AND s.node_id = ? AND p.id != ? AND p.block_id NOT IN (SELECT block_id FROM trash)`,
    ).get(block, node, place.id)
    if (place.own && elsewhere === undefined && sharedNodeOf(db, block) === node) {
      trashBlock(ctx, block)
      if (this.host.writes()) this.dropUnder(block)
      this.forget(block)
      return
    }
    removePlacement(ctx, place.id)
  }

  /** The last pass, then no more. */
  async stop(): Promise<void> {
    await this.settle()
    this.stopped = true
  }
}

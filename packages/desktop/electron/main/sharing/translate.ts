// A shared node's rows kept in step between the index and the node's document
// (docs/plans/shared-node.md, SN2 step 2, D1, D5), by the workspace's own translator
// and applier, as the workspace's document is kept with its index
// (`../document/document.ts`).
//
// A row made, moved or sent to the Trash on this computer names its list
// (`touched.ts`), and the translator writes the list into the document as the index
// holds it (`shared-reading.ts`). Each import of the node lands in a turn of the
// write line: first the lists the index changed are written into the document, then
// the import, then the applier writes into the index the lists it changed
// (`shared-lists.ts`), and the repairs a merge leaves follow (`../document/repairs.ts`):
// a list holding a row twice keeps the entry that outranks the other, a row two members
// moved two ways stays where the later move put it, and a row two members put under
// each other at once goes back to where it came from. Nothing writes the index between
// the import and the applier, so the translator is one-way: the index it reads has
// taken every import, and a merge lives in the document alone.
//
// A record of the import that reached the document and not the index (`TAKING`) lets
// a start tell which side changed: the lists it names are the document's to write into
// the index, and every other list that reads otherwise is the index's to write into the
// document. A list left waiting for a row whose record hasn't come is written again at
// every take, and at a start (`WAITING`).
//
// A member who views writes nothing into the document: the index follows it.

import type { Database } from 'better-sqlite3'
import { statement } from '../db/statements.js'
import { Applier, noNames, type DocumentNames } from '../document/applier.js'
import { DocumentSide } from '../document/document-side.js'
import { DocumentReader } from '../document/reader.js'
import { Repairs } from '../document/repairs.js'
import { Translator } from '../document/translator.js'
import type { Ctx } from '../services/context.js'
import { anyPrivate, settleArrived } from '../services/private-places.js'
import { asSharing } from '../services/shared-guard.js'
import { settleMarks } from '../services/taken-out.js'
import { runSteps } from '../services/write-line.js'
import { labelInner, nextTask, recordWritten, type ProjectionHost } from './projection.js'
import type { RowRecord, SharedDocument } from './shared-document.js'
import { fileLines, keepRefused, refusedOf, refuses, type Refused } from './refused.js'
import { SharedLists, type ListsWrote } from './shared-lists.js'
import { ofNode, placesOf, privatesApart, rowsUnder, SharedReading } from './shared-reading.js'

/** How long a check of a node's lists runs before the event loop turns, ms. */
const CHECK_MS = 8

/** The loops one take breaks at most: each is read from the index the last one wrote. */
const LOOPS_A_TAKE = 64

/** Where the node's store keeps the lists of an import the index hasn't taken yet. */
const TAKING = 'taking'

/** Where the node's store keeps the lists waiting for a row whose record hasn't come. */
const WAITING = 'waiting-lists'

/** What the rows need of their node. */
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
  /** The rows refused, by their parent, told to the triggers: a block that goes names the lists that wait for its id. */
  refused: (refused: Refused) => void
  /** The node's lists the index changed that `touched.ts` recorded and nothing has read yet: read and cleared. */
  touched: () => string[]
}

/** The translator, the applier and the repairs on one connection to the index. */
interface Engine {
  db: Database
  reading: SharedReading
  translator: Translator<RowRecord>
  lists: SharedLists
  applier: Applier
  repairs: Repairs
}

/** What `compared` found of one list. */
interface Compared {
  differs: boolean
  lost: string[]
  refused: boolean
  privates: boolean
}

/**
 * How a list of the node's rows reads in the index against the document: alike, or otherwise (`differs`), which the
 * index writes into the document; and the rows the document holds a record of that the index doesn't hold (`lost`, a
 * Rebuild Index from files that lacked them), which the document writes into the index. A row this computer refuses
 * (`refused.ts`) is left out, and `refused` says the list holds one. Which private places a list has is the document's
 * to say: one that only either side has is left out, and `privates` says the document writes the list into the index.
 */
function compared(db: Database, node: string, parent: string, document: SharedDocument): Compared {
  const held = statement(db, 'SELECT 1 FROM blocks WHERE id = ?', { pluck: true })
  const listed = new Set(document.children(parent).map((entry) => entry.b))
  const places = placesOf(db, node, parent).filter((place) => place.private !== true || listed.has(place.block))
  const here = places.map((place) => place.block)
  const kept = new Set(places.filter((place) => place.private === true).map((place) => place.block))
  const seen = new Set<string>()
  const there: string[] = []
  const lost: string[] = []
  let refused = false
  for (const entry of document.children(parent)) {
    if (seen.has(entry.b)) continue
    seen.add(entry.b)
    if (refuses(db, node, entry)) refused = true
    else if (held.get(entry.b) !== undefined || kept.has(entry.b)) there.push(entry.b)
    else if (entry.r !== 1 && document.has(entry.b)) lost.push(entry.b)
  }
  return { differs: here.length !== there.length || here.some((b, i) => b !== there[i]), lost, refused, privates: privatesApart(db, document, parent) }
}

/** What a check of every list found: the lists that differ, the ones the document writes into the index, the rows the index lost, and whether a list holds a refused row or other private places. */
interface Found {
  differing: Set<string>
  missing: DocumentNames
  lost: Set<string>
  refused: boolean
  privates: boolean
}

/** What `compared` found of `parent`'s list, added to what the check has found. */
function noteCompared(found: Found, parent: string, how: Compared): void {
  if (how.differs) found.differing.add(parent)
  for (const b of how.lost) found.lost.add(b)
  found.refused ||= how.refused
  found.privates ||= how.privates
  if (how.differs || how.lost.length > 0 || how.refused || how.privates) found.missing.lists.add(parent)
}

/** The record of a take the index hasn't taken, as the node's store keeps it. */
function takingOf(document: SharedDocument): DocumentNames | null {
  const raw = document.meta(TAKING)
  if (raw === null) return null
  const kept = JSON.parse(raw) as { lists: string[]; inserted: string[] }
  const names = noNames()
  for (const parent of kept.lists) names.lists.add(parent)
  for (const id of kept.inserted) names.inserted.add(id)
  return names
}

export class Rows {
  /** The lists the index changed since the last translate. */
  private readonly named = new Set<string>()
  /** The lists waiting for a row whose record hasn't come: written again at every take. */
  private waits: Set<string>
  /** The rows this computer refuses, by the parent that lists them (`refused.ts`). */
  private readonly refused: Refused
  private engine: Engine | null = null
  /** The rows a start's check found the index lost, kept in the document while it writes the index's lists there. */
  private lost: ReadonlySet<string> = new Set()
  private cancel: (() => void) | null = null
  private stopped = false

  constructor(private readonly host: RowsHost) {
    this.waits = new Set(JSON.parse(host.document.meta(WAITING) ?? '[]') as string[])
    this.refused = refusedOf(host.document)
  }

  /** Lists the index changed: written into the document at the event loop's next turn. */
  mark(lists: Iterable<string>): void {
    for (const id of lists) this.named.add(id)
    if (this.named.size > 0) this.soon()
  }

  private soon(): void {
    if (this.stopped || this.cancel !== null) return
    this.cancel = this.host.wait(0, () => {
      this.cancel = null
      this.host.line(() => this.settle())
    })
  }

  /** Whether lists wait to be written into the document. */
  get waiting(): boolean {
    return this.named.size > 0
  }

  /** Whether the index let go of a block that kept a row of the node out: the row is taken now. */
  private freed(): boolean {
    const held = statement(this.host.ctx().db, 'SELECT 1 FROM blocks WHERE id = ?')
    return [...this.refused.values()].some((ids) => [...ids].some((id) => held.get(id) === undefined))
  }

  /** The lists the index changed written into the document now, in a turn of the write line, and the rows it lets in at last taken. */
  async settle(): Promise<void> {
    this.cancel?.()
    this.cancel = null
    await this.inTurn(() => {
      const wrote = this.translate()
      return (this.freed() && this.land(noNames())) || wrote
    })
  }

  /**
   * An import landing (`importing`, which answers whether it took anything),
   * in a turn of the write line: the lists the index changed go into the
   * document first, then the import, then the index takes the lists it
   * changed, with the repairs the merge leaves.
   */
  async take(importing: () => boolean): Promise<void> {
    await this.inTurn(() => {
      const wrote = this.translate()
      const at = this.host.document.point()
      if (!importing()) return wrote
      return this.land(this.host.document.namesSince(at)) || wrote
    })
  }

  /** `fn` in a turn of the write line, the windows told of nothing it writes; the windows hear once it wrote. */
  private async inTurn(fn: () => boolean): Promise<void> {
    const ctx = this.host.ctx()
    const run = (): boolean => this.host.asNoWindow(fn)
    const wrote = ctx.line === undefined ? run() : await ctx.line.turn(run)
    if (wrote) this.host.announce()
  }

  /** The engine on the index's connection now: made again after a reload. */
  private engineOf(db: Database): Engine {
    if (this.engine?.db === db) return this.engine
    const { node, document, device, clock } = this.host
    const reading = new SharedReading(db, node, document, (b) => this.lost.has(b), this.refused)
    const lists = new SharedLists(this.host.ctx, node, document, this.host.writes, this.refused)
    this.engine = {
      db,
      reading,
      translator: new Translator(db, document.buckets, reading, device, clock),
      lists,
      applier: new Applier(db, new DocumentReader(db), new DocumentSide(document.buckets), lists),
      repairs: new Repairs(db, document.buckets, device, clock, node),
    }
    return this.engine
  }

  /**
   * The nodes this person lacked that have a home by now, given their places in the shared lists
   * (docs/plans/private-rows.md), and filed in the Library as a node with a second place is. Whether any was.
   */
  private arrived(): boolean {
    const ctx = this.host.ctx()
    if (!anyPrivate(ctx.db)) return false
    const arrived = ctx.db.transaction(() =>
      asSharing(ctx.db, () =>
        this.host.passing(() => {
          const ids = settleArrived(ctx.db)
          fileLines(ctx, ids)
          return ids
        }),
      ),
    )()
    if (arrived.length > 0) ctx.requestOrgSync()
    return arrived.length > 0
  }

  /**
   * The lists the index changed, written into the document; what that wrote goes to the windows and the relay. A list
   * whose private places the index changed is the document's there, and is written into the index after. Whether the
   * index was written.
   */
  private translate(): boolean {
    const arrived = this.arrived()
    for (const id of this.host.touched()) this.named.add(id)
    if (this.named.size === 0) return arrived
    const lists = new Set(this.named)
    this.named.clear()
    if (this.host.writes()) this.write(lists)
    const { db } = this.host.ctx()
    const apart = [...lists].filter((parent) => ofNode(db, this.host.node, parent) && privatesApart(db, this.host.document, parent))
    if (apart.length === 0) return arrived
    return this.land({ ...noNames(), lists: new Set(apart) }) || arrived
  }

  /** `lists` as the index holds them, written into the document by the translator. */
  private write(lists: ReadonlySet<string>): void {
    const changes = new Map([['list', new Set(lists)]])
    const { document } = this.host
    const engine = this.engineOf(this.host.ctx().db)
    const before = document.version()
    engine.translator.translate(changes)
    const texts = engine.reading.texts.splice(0)
    if (texts.length > 0) recordWritten(document, texts, false)
    if (document.gainedSince(before)) this.host.merged([document.peer], document.updatesSince(before))
    // The first write after a take-out holds the drop: a mark with no point takes the point saved now.
    document.save()
    this.marks([])
  }

  /**
   * The node's marks (`shared_taken_out`) brought in line with its document (`settleMarks`): a mark with no point
   * takes the point where the document holds no record of its row, and a stamped mark of one of `rows` (every one
   * when null) goes where the document holds the row again at a point that includes its own. A document that holds
   * nothing yet says nothing of any mark. Whether the index was written; the save hears of it.
   */
  private marks(rows: readonly string[] | null): boolean {
    const { document, node } = this.host
    if (document.point().length === 0) return false
    const ctx = this.host.ctx()
    const reading = { has: (id: string) => document.has(id), point: () => document.markPoint(), includes: (point: string) => document.includesPoint(point) }
    const wrote = settleMarks(ctx.db, node, reading, rows)
    if (wrote) ctx.requestOrgSync()
    return wrote
  }

  /** The node's marks judged against its document whole, in a turn of the write line: the sharing service's settle runs it. */
  async marksTaken(): Promise<void> {
    await this.inTurn(() => {
      this.marks(null)
      return false
    })
  }

  /**
   * What `names` names written into the index, the repairs after, with the
   * guard lifted and the triggers that record the index's own changes
   * muted. The record of the take stays in the node's store until the index
   * holds it. Whether the index was written.
   */
  private land(names: DocumentNames): boolean {
    const { document } = this.host
    // A mark whose row came back goes before the applier reads the marks (`letGo`).
    this.marks([...names.records, ...names.inserted])
    for (const parent of this.waits) names.lists.add(parent)
    if (names.lists.size === 0) {
      document.save()
      return false
    }
    document.transaction(() => {
      document.save()
      document.setMeta(TAKING, JSON.stringify({ lists: [...names.lists], inserted: [...names.inserted] }))
    })
    const before = document.version()
    const ctx = this.host.ctx()
    const wrote = this.writeIndex(ctx, names)
    // A row the take made before a row it links to, of the same update, reads that row's name once all are in (#2459).
    const texts = new Map(wrote.texts)
    asSharing(ctx.db, () => {
      this.host.passing(() => {
        ctx.db.transaction(() => {
          runSteps(labelInner(ctx, document, texts))
        })()
      })
    })
    if (texts.size > 0) recordWritten(document, texts, false)
    if (wrote.shown.length > 0) this.host.texts(wrote.shown)
    // A row that left the node goes from the document with the rows under it, as this computer's own operation.
    if (this.host.writes()) {
      for (const id of wrote.trashed) {
        for (const at of [
          ...rowsUnder(
            (row) => document.children(row),
            (row) => document.has(row),
            id,
          ),
        ])
          document.dropRow(at)
      }
    }
    document.transaction(() => {
      document.setMeta(TAKING, null)
      document.setMeta(WAITING, this.waits.size === 0 ? null : JSON.stringify([...this.waits]))
      keepRefused(document, this.refused)
    })
    this.host.refused(this.refused)
    if (document.gainedSince(before)) this.host.merged([document.peer], document.updatesSince(before))
    else document.save()
    return wrote.wrote
  }

  /** The applier's writes and the repairs', each pass of the applier in its own transaction. */
  private writeIndex(ctx: Ctx, names: DocumentNames): ListsWrote {
    const { db } = ctx
    const { applier, lists, repairs } = this.engineOf(db)
    const now = this.host.clock()
    const waits = new Set<string>()
    const awaited = new Set<string>()
    const apply = (more: DocumentNames): boolean => {
      if (more.lists.size === 0) return false
      const applied = asSharing(db, () => this.host.passing(() => applier.applyLists(more, now)))
      for (const parent of more.lists) waits.delete(parent)
      for (const parent of applied.waiting) waits.add(parent)
      for (const b of applied.awaited) awaited.add(b)
      return true
    }
    apply(names)
    // A list written before the one that makes a row of it, for another place of that row: written again once the row is made.
    const held = statement(db, 'SELECT 1 FROM blocks WHERE id = ?')
    if ([...awaited].some((b) => held.get(b) !== undefined)) apply({ ...noNames(), lists: new Set(waits) })
    if (this.host.writes()) this.repair(repairs, names, apply)
    this.waits = new Set([...[...this.waits].filter((parent) => !names.lists.has(parent)), ...waits])
    return lists.taken()
  }

  /** The repairs a merge leaves, as the workspace's take makes them (`../document/document.ts`, `repairSteps`). */
  private repair(repairs: Repairs, names: DocumentNames, apply: (more: DocumentNames) => boolean): void {
    const none: ReadonlySet<string> = new Set()
    apply(repairs.places(names.lists, none))
    apply(repairs.places(none, names.inserted))
    // One loop a pass: the first row, in the import's order, that stands under itself.
    for (let pass = 0; pass < LOOPS_A_TAKE; pass++) {
      const broken = repairs.loops(names.inserted)
      if (!apply(broken)) break
      apply(repairs.places(broken.lists, broken.inserted))
    }
  }

  /**
   * Every list of the node compared, at a start and after a reload. An
   * import the index hadn't taken when the computer stopped is taken first.
   * A list that reads otherwise in the index than in the document is then
   * the index's change, written into the document, and a row the document
   * holds that the index lost (a Rebuild Index from files that lacked it)
   * is the document's, kept there meanwhile and written into the index
   * after; for a member who views, every list that differs is the
   * document's. It reads in slices of `CHECK_MS`, on the node's own line.
   */
  async check(): Promise<void> {
    const { document, node } = this.host
    this.host.refused(this.refused)
    const taking = takingOf(document)
    if (taking !== null || this.waits.size > 0) await this.inTurn(() => this.land(taking ?? noNames()))
    if (anyPrivate(this.host.ctx().db)) await this.inTurn(() => this.arrived())
    const db = (): Database => this.host.ctx().db
    const parents = new Set<string>([node, ...document.parents()])
    const held = statement(db(), 'SELECT DISTINCT p.parent_id FROM placements p JOIN shared_blocks s ON s.block_id = p.parent_id WHERE s.node_id = ?', {
      pluck: true,
    }).all(node) as string[]
    for (const id of held) parents.add(id)
    const read = await this.compareAll(parents)
    if (read === null) return
    const { differing, missing, lost, refused, privates } = read
    const writes = this.host.writes()
    this.lost = lost
    // The refused rows are named before the index's own lists go into the document, which keeps their entries.
    if (refused) this.nameRefused(missing.lists)
    try {
      if (writes && differing.size > 0) {
        this.mark(differing)
        await this.settle()
      }
      if (!writes || lost.size > 0 || refused || privates) await this.inTurn(() => this.land(missing))
    } finally {
      this.lost = new Set()
    }
  }

  /** The rows each of `parents` lists and this computer refuses, kept as the applier keeps them. */
  private nameRefused(parents: Iterable<string>): void {
    const { document, node } = this.host
    const { db } = this.host.ctx()
    for (const parent of parents) {
      const ids = document.children(parent).filter((entry) => refuses(db, node, entry))
      if (ids.length > 0) this.refused.set(parent, new Set(ids.map((entry) => entry.b)))
    }
    keepRefused(document, this.refused)
    this.host.refused(this.refused)
  }

  /**
   * Each list read against the document in slices of `CHECK_MS`: the ones
   * that differ, the ones the document writes into the index (for a member
   * who views, every one that differs), and the rows the index lost. Null
   * once the node stopped.
   */
  private async compareAll(parents: Iterable<string>): Promise<Found | null> {
    const { document, node } = this.host
    const found: Found = { differing: new Set(), missing: noNames(), lost: new Set(), refused: false, privates: false }
    let began = performance.now()
    for (const parent of parents) {
      const { db } = this.host.ctx()
      if (ofNode(db, node, parent)) noteCompared(found, parent, compared(db, node, parent, document))
      if (performance.now() - began < CHECK_MS) continue
      await nextTask()
      if (this.stopped) return null
      began = performance.now()
    }
    return found
  }

  /** The last translate, then no more. */
  async stop(): Promise<void> {
    await this.settle()
    this.stopped = true
  }
}

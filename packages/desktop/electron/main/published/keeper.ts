// The keeper of published nodes (docs/plans/n4-publish.md, 4.6): it knows when
// a published node changed. It holds in memory every block that went public
// with a published node, and looks up in that set the blocks, lists, places,
// tags, fields and formulas each change set names. A hit marks the node
// changed, in one statement on `published.db`, and a miss costs nothing, so a
// person who has published nothing pays one comparison of a number with zero
// at each write. Once writing pauses for 2 seconds, each node marked since is
// read in units, as a plan is, and compared with what the instance holds,
// which leaves it changed or in step. A tag's colour goes public with each row
// that carries the tag, and the write of one names no row, so after it every
// published node is read.
//
// At an open, after a reload, and when the windows are told to read
// everything, every published node is read again. So is every other one when
// the public set changes: a Publish or an Unpublish landed, or a mark came or
// went with a load. A row that links to another node travels as a link while
// that node is public and as its label otherwise, so the change reaches rows
// no write named. A mark another computer wrote adds its node as `unknown`
// until a reconcile has read that instance's list. A node whose block is in
// the Trash, gone, or live with no mark has left the notes and stays public
// (D14): the keeper names it, and sends nothing for it. One that a window's
// own call moved to the Trash is told to that window at the write, for its
// toast (4.11).
//
// Reconcile is its one use of the network: the instance's list read into
// `receipts` with the journal settled, the handle and the card read, the
// removals carried both ways, and a later card uploaded.

import type { Database } from 'better-sqlite3'
import { canonicalJson, laterProfile } from '@aleph/identity'
import {
  PUBLISH_UNIT_MS,
  now as clockNow,
  type ChangeSet,
  type DeviceRemoval,
  type LeftState,
  type PublicKeyHex,
  type PublishedBlock,
  type PublishFailure,
  type PublishingResult,
  type RootState,
  type SignedProfile,
} from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { markedAmong, markOf, publishable, publishedRoots } from '../services/published-mark.js'
import { inLine } from '../services/write-line.js'
import type { PublishClient } from './client.js'
import type { DeviceKeyHolder } from './device-key.js'
import { compare } from './diff.js'
import { nodeName } from './node-name.js'
import { readNode, type NodeKnown } from './plan.js'
import { refreshReceipts, type Sender } from './send.js'
import { nextUnit } from './units.js'
import {
  holdsPublished,
  markChanged,
  type Owner,
  putRoot,
  readJournal,
  readMembers,
  readMembership,
  readReceiptsAt,
  readRoot,
  readRoots,
  type Receipt,
  setFirstMembers,
  settleRoot,
  takedownOf,
} from './store.js'

/** How long writing pauses before the nodes it marked are read (4.6). */
const KEEPER_PAUSE_MS = 2000
/** The least time between two reconciles that reloads ask for (4.6). */
const RECONCILE_EVERY_MS = 60_000
const DONE: PublishingResult = { ok: true, value: null }

/** What the keeper needs of the identity service. */
export interface KeeperIdentity extends DeviceKeyHolder {
  /** The removals this computer knows, each the person's and verified. */
  knownRemovals: () => Promise<readonly DeviceRemoval[]>
  /** Merges the removals an instance holds that verify as the person's. */
  learnRemovals: (removals: readonly DeviceRemoval[]) => Promise<number>
}

/** What the keeper works with. */
export interface KeeperOptions {
  /** The publishing cache, `published.db`. */
  db: Database
  /** The open workspace, or null with none open. */
  getCtx: () => Ctx | null
  /** Hears every change set: `onChangeSet` of `ipc/graph-changed.ts`, passed in, since this folder imports nothing from `ipc`. */
  onChangeSet: (listener: (set: ChangeSet | null) => void) => () => void
  /** The person's key, or null with no identity here: a node found by its mark is kept under it. */
  person: () => PublicKeyHex | null
  /** The domains this computer has used (`readDomains`). */
  domains: () => readonly string[]
  clientFor: (domain: string) => PublishClient
  identity: KeeperIdentity
  /** The display name's latest card, which reconcile uploads where the instance holds an earlier one or none. */
  card?: () => SignedProfile | null
  /**
   * Runs a reconcile at its turn among the publishing calls: a reconcile
   * settles the journal, so one that came during a publish would take back
   * what the publish had just sent. At once by default.
   */
  inTurn?: <T>(job: () => Promise<T>) => Promise<T>
  /** Told each time a node's state changes, so the windows ask `published:state` again. */
  told?: () => void
  /** Told of a published node that the calls of `windows` moved to the Trash, still public (4.11). */
  left?: (node: { root: string; title: string }, windows: readonly number[]) => void
  /** The app's clock, in Unix milliseconds. */
  clock?: () => number
  /** The pause before a read: 2 seconds, unless a test shortens it. */
  pauseMs?: number
}

/** A published node as the keeper holds it. */
interface Kept {
  domain: string
  author: PublicKeyHex
  title: string
  /** Its state against the instance, as last read. */
  state: RootState
  /** How it left the notes, still public (D14); null while it is live and marked. */
  left: LeftState | null
  /** Found by its mark, and read only once a reconcile has read its instance's list. */
  unlisted: boolean
}

/** What a read running now hears of the writes: the ids the change sets named since it last asked, or everything. */
interface Watch {
  named: Set<string>
  all: boolean
}

/** What a read of a node found. */
interface Found {
  state: RootState
  title: string
  /** The walk's blocks that the instance holds: the blocks of a node found by its mark. */
  held: string[]
}

/** Where a block stands for a published node: null while it is live and marked, else how it left the notes (D14). */
function leftOf(mark: { domain: string | null; trashed: boolean } | null): LeftState | null {
  if (mark === null) return 'gone'
  if (mark.trashed) return 'in-trash'
  return mark.domain === null ? 'unmarked' : null
}

/** The ids a change set names that the look-up reads (4.6): its blocks, lists, places, tags, fields and formulas. */
function* namedIn(set: ChangeSet): Generator<string, void, void> {
  yield* set.blocks
  for (const list of set.lists) if (list !== null) yield list
  yield* set.places
  yield* set.tags
  yield* set.fields
  if (set.formulas !== undefined) yield* set.formulas
}

/** A failure of the instance's client, told as publishing's: a `not-found` once the person has an account means the account is gone. */
const failure = (code: PublishFailure, domain: string): PublishingResult => ({ ok: false, reason: code === 'not-found' ? 'no-account' : code, domain })

const firstOf = (set: ReadonlySet<string>): string | undefined => set.values().next().value

/** A promise and the way to settle it, for what waits on the pause. */
interface Waiting {
  promise: Promise<void>
  resolve: () => void
}

function waiting(): Waiting {
  let resolve = (): void => {}
  const promise = new Promise<void>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

export class Keeper {
  private readonly roots = new Map<string, Kept>()
  /** Every block that went public with a published node, and the nodes it went with. */
  private readonly members = new Map<string, string[]>()
  /** Each published node's blocks, as they went public. */
  private readonly membersOf = new Map<string, string[]>()
  private readonly watches = new Set<Watch>()
  /** Nodes a write named, read once writing pauses. */
  private readonly marked = new Set<string>()
  /** Nodes to read now, a node at a time. */
  private readonly due = new Set<string>()
  /** The handle each instance answered at the last reconcile. */
  private readonly handles = new Map<string, string | null>()
  private readonly clock: () => number
  private readonly pauseMs: number
  private readonly unsubscribe: () => void
  private pause: NodeJS.Timeout | null = null
  private pauseEnd: Waiting | null = null
  private working: Promise<void> | null = null
  private reconciling: Promise<PublishingResult> | null = null
  /** The reads of the marks that `null` started, which nobody awaits. */
  private readonly syncing = new Set<Promise<void>>()
  private reconcileTimer: NodeJS.Timeout | null = null
  private lastAsked = -Infinity
  private stopped = false

  constructor(private readonly o: KeeperOptions) {
    this.clock = o.clock ?? clockNow
    this.pauseMs = o.pauseMs ?? KEEPER_PAUSE_MS
    this.load()
    this.unsubscribe = o.onChangeSet(this.heard)
  }

  /** Where node `root` stands: its state against the instance, or how it left the notes; null for a node that isn't published. */
  stateOf(root: string): RootState | LeftState | null {
    const kept = this.roots.get(root)
    return kept === undefined ? null : (kept.left ?? kept.state)
  }

  /** The published nodes whose notes differ from the public copy (`PublishedView.changed`). */
  changed(): string[] {
    return [...this.roots].filter(([, kept]) => kept.left === null && kept.state === 'changed').map(([root]) => root)
  }

  /** The published nodes the instance's operator took down (`PublishedView.takenDown`). */
  takenDown(): string[] {
    return [...this.roots].filter(([, kept]) => kept.left === null && kept.state === 'taken-down').map(([root]) => root)
  }

  /** The nodes still public whose block left the notes, each with how (D14): what `PublishedView.left` counts and Settings lists. */
  left(): Array<{ root: string; state: LeftState }> {
    const out: Array<{ root: string; state: LeftState }> = []
    for (const [root, kept] of this.roots) if (kept.left !== null) out.push({ root, state: kept.left })
    return out
  }

  /** The handle the person holds on `domain`, as the last reconcile read it: null for none, undefined before one. */
  handle(domain: string): string | null | undefined {
    return this.handles.get(domain)
  }

  /**
   * A read's way to know whether a write named one of its blocks while it
   * runs: `touched` for `readNode`, and `stop` once the read has ended. The
   * blocks are the read's own walk, so a node never published is known too.
   */
  watch(): { touched: NodeKnown['touched']; stop: () => void } {
    const watch: Watch = { named: new Set(), all: false }
    this.watches.add(watch)
    return {
      touched: (walked) => {
        let hit = watch.all
        for (const id of watch.named) {
          if (hit) break
          hit = walked(id)
        }
        watch.named.clear()
        watch.all = false
        return hit
      },
      stop: () => {
        this.watches.delete(watch)
      },
    }
  }

  /** At an open (4.6): the marks read, then a reconcile when a published node or an account exists, which reads every published node after it. */
  async opened(): Promise<void> {
    await this.syncNow()
    if (this.roots.size > 0 || this.o.domains().length > 0) await this.reconcile()
  }

  /**
   * After a reload from the files (4.6), whose headings were `changed`: the
   * marks read and every published node read again, and a reconcile, at most
   * once a minute, when the reload named a published block or a mark came or went.
   */
  async reloaded(changed: readonly string[]): Promise<void> {
    const moved = await this.syncNow()
    if (moved === null) return
    this.queueAll()
    if (moved || changed.some((id) => this.members.has(id) || this.roots.has(id))) this.reconcileSoon()
  }

  /**
   * A Publish or an Unpublish of `root` landed (4.6): what the call kept of the
   * node is read from the cache, and every other published node is read again,
   * since the public set changed.
   */
  landed(root: string): void {
    this.reread(root)
    this.marked.delete(root)
    this.due.delete(root)
    for (const other of this.roots.keys()) if (other !== root) this.due.add(other)
    this.tell()
    this.work()
  }

  /**
   * Reconcile (4.6), on each instance the person uses: the list read into
   * `receipts` and the journal settled (`refreshReceipts`), the handle and the
   * card read, the removals the instance lacks sent and the ones it holds
   * merged, and a later card uploaded. Every published node is read again
   * after it. One runs at a time, and a call while one runs answers that one.
   * Answers the first failure, or ok.
   */
  reconcile(): Promise<PublishingResult> {
    const inTurn = this.o.inTurn ?? (<T>(job: () => Promise<T>): Promise<T> => job())
    this.reconciling ??= inTurn(async () => (this.stopped ? DONE : this.reconcileAll())).finally(() => {
      this.reconciling = null
    })
    return this.reconciling
  }

  /** Resolves once nothing waits: no pause armed, no read of the marks, no node's read due or running, no reconcile running. A reconcile a reload asked for and not yet started isn't waited for. */
  async idle(): Promise<void> {
    for (;;) {
      const waiting = [this.pauseEnd?.promise, this.reconciling, this.working, ...this.syncing].filter((p) => p !== undefined && p !== null)
      if (waiting.length === 0) return
      await Promise.allSettled(waiting)
    }
  }

  /** Stops hearing the change sets, and drops what waits. */
  stop(): void {
    this.stopped = true
    this.unsubscribe()
    if (this.pause !== null) clearTimeout(this.pause)
    if (this.reconcileTimer !== null) clearTimeout(this.reconcileTimer)
    this.pause = null
    this.reconcileTimer = null
    this.pauseEnd?.resolve()
    this.pauseEnd = null
    this.watches.clear()
    this.marked.clear()
    this.due.clear()
  }

  /** What the cache holds: each published node, as not yet placed in the notes, and the blocks that went public with each. */
  private load(): void {
    for (const row of readRoots(this.o.db)) {
      this.roots.set(row.root, { domain: row.domain, author: row.author, title: row.title, state: row.state, left: null, unlisted: row.state === 'unknown' })
    }
    const of = new Map<string, string[]>()
    for (const [root, id] of readMembership(this.o.db)) {
      const ids = of.get(root)
      if (ids === undefined) of.set(root, [id])
      else ids.push(id)
    }
    for (const [root, ids] of of) this.setMembersOf(root, ids)
  }

  /** The look-up at each change set (4.6), and `null`, which reads every published node again. */
  private readonly heard = (set: ChangeSet | null): void => {
    if (this.stopped) return
    if (set === null) {
      this.everything()
      return
    }
    if (set.device === true && set.blocks.length > 0) this.taken(set.blocks)
    this.trashMoves(set)
    if (this.members.size === 0 && this.watches.size === 0) return
    let turned = false
    for (const id of namedIn(set)) {
      for (const watch of this.watches) watch.named.add(id)
      const roots = this.members.get(id)
      if (roots !== undefined && this.hit(roots)) turned = true
    }
    if (turned) this.tell()
    if (set.globals.includes('tag-settings')) this.recoloured()
    if (this.marked.size > 0) this.armPause()
  }

  /**
   * A tag's settings changed, its colour perhaps, which every published row
   * that carries the tag holds, and the change set names none of them. Each
   * node is read once writing pauses, and a read running now starts again.
   * None is marked changed before its read, since only the read knows whether
   * the colour reaches it.
   */
  private recoloured(): void {
    for (const watch of this.watches) watch.all = true
    for (const [root, kept] of this.roots) if (kept.left === null) this.marked.add(root)
  }

  /**
   * A published node the set names that went into the Trash, or came out of it,
   * is placed at once (D14), and one that a window's call moved there is told
   * to that window (4.11). With nothing published this is one comparison.
   */
  private trashMoves(set: ChangeSet): void {
    if (this.roots.size === 0) return
    const ctx = this.o.getCtx()
    if (ctx === null) return
    for (const id of new Set(namedIn(set))) {
      const kept = this.roots.get(id)
      if (kept === undefined) continue
      const mark = markOf(ctx.db, id)
      const left = leftOf(mark)
      const was = kept.left
      if (left !== 'in-trash' && was !== 'in-trash') continue
      this.leave(id, kept, left)
      if (was !== 'in-trash' && mark !== null && set.from.length > 0 && kept.state !== 'taken-down')
        this.o.left?.({ root: id, title: nodeName(ctx.db, id, mark.content) }, set.from)
    }
  }

  /** The card carried to `domain` at once, when the instance holds none or an earlier one (4.8). One that doesn't answer gets it at the next reconcile. */
  async cardChanged(domain: string): Promise<PublishingResult> {
    const person = this.o.person()
    if (person === null) return { ok: false, reason: 'no-identity' }
    const client = this.o.clientFor(domain)
    const author = await client.readAuthor({ params: { author: person } })
    return author.ok ? this.carryCard(client, author.value.profile) : failure(author.code, domain)
  }

  /** A write named a block of `roots`: each is read once writing pauses, and each that stood in step is marked changed, in one statement for them all. */
  private hit(roots: readonly string[]): boolean {
    const turning: string[] = []
    for (const root of roots) {
      const kept = this.roots.get(root)
      if (kept === undefined) continue
      this.marked.add(root)
      if (kept.left !== null || kept.state !== 'in-step') continue
      kept.state = 'changed'
      turning.push(root)
    }
    if (turning.length > 0) markChanged(this.o.db, turning)
    return turning.length > 0
  }

  /** A take from another computer's log, which can bring a mark: its node is added, and every other node is read again (4.6). */
  private taken(blocks: readonly string[]): void {
    const ctx = this.o.getCtx()
    if (ctx === null || this.o.person() === null) return
    let came = false
    for (const id of markedAmong(ctx.db, blocks)) if (!this.roots.has(id) && this.found(ctx.db, id)) came = true
    if (!came) return
    this.tell()
    this.queueAll()
    this.reconcileSoon()
  }

  /** Told to read everything: a whole reload, a whole take, a rollback. */
  private everything(): void {
    for (const watch of this.watches) watch.all = true
    const sync = this.reloaded([]).catch((err: unknown) => {
      console.error('[publish] reading the marks again failed:', err)
    })
    this.syncing.add(sync)
    void sync.finally(() => this.syncing.delete(sync))
  }

  /** A node another computer published, found by its mark: kept as `unknown` until a reconcile has read its instance's list. False for a mark on a block that can't be published. */
  private found(db: Database, id: string): boolean {
    const person = this.o.person()
    const mark = markOf(db, id)
    const domain = mark === null ? null : mark.domain
    if (person === null || mark === null || domain === null || (!mark.trashed && !publishable(db, id))) return false
    const kept: Kept = { domain, author: person, title: nodeName(db, id, mark.content), state: 'unknown', left: leftOf(mark), unlisted: true }
    this.roots.set(id, kept)
    putRoot(this.o.db, { root: id, domain: kept.domain, author: person, title: kept.title, state: 'unknown', publishedAt: null, checkedAt: null })
    return true
  }

  /** The marks as the index holds them now: a node found by its mark added, and where each kept node stands. Answers whether a mark came or went. */
  private syncMarks(db: Database): boolean {
    const marked = new Map(publishedRoots(db).map((root) => [root.id, root]))
    let moved = false
    for (const id of marked.keys()) if (!this.roots.has(id) && this.found(db, id)) moved = true
    for (const [root, kept] of this.roots) if (this.leave(root, kept, leftOf(marked.get(root) ?? markOf(db, root)))) moved = true
    return moved
  }

  /** `syncMarks` at its turn in the write line. Null with no workspace open. */
  private async syncNow(): Promise<boolean | null> {
    const open = this.o.getCtx()
    if (open === null) return null
    return inLine(open, () => {
      const ctx = this.o.getCtx()
      return ctx === null ? null : this.syncMarks(ctx.db)
    })
  }

  /**
   * Node `root` now stands as `left` says. A mark that came or went changes the
   * public set, so every other node is read again. Answers whether it did.
   */
  private leave(root: string, kept: Kept, left: LeftState | null): boolean {
    if (kept.left === left) return false
    const marking = kept.left === 'unmarked' || left === 'unmarked'
    kept.left = left
    this.tell()
    if (!marking) return false
    for (const other of this.roots.keys()) if (other !== root) this.due.add(other)
    this.work()
    return true
  }

  /** What the cache now holds of node `root`, after a call wrote it: forgotten once it holds nothing. */
  private reread(root: string): void {
    const row = readRoot(this.o.db, root)
    if (row === null) {
      this.roots.delete(root)
      this.setMembersOf(root, [])
      return
    }
    this.roots.set(root, { domain: row.domain, author: row.author, title: row.title, state: row.state, left: null, unlisted: false })
    this.setMembersOf(root, readMembers(this.o.db, root))
  }

  /** Makes `ids` node `root`'s blocks in memory. */
  private setMembersOf(root: string, ids: readonly string[]): void {
    for (const id of this.membersOf.get(root) ?? []) {
      const others = (this.members.get(id) ?? []).filter((other) => other !== root)
      if (others.length === 0) this.members.delete(id)
      else this.members.set(id, others)
    }
    this.membersOf.delete(root)
    if (ids.length === 0) return
    const unique = [...new Set(ids)]
    this.membersOf.set(root, unique)
    for (const id of unique) this.members.set(id, [...(this.members.get(id) ?? []), root])
  }

  private tell(): void {
    this.o.told?.()
  }

  private queueAll(): void {
    for (const root of this.roots.keys()) this.due.add(root)
    this.work()
  }

  /** Writing hasn't paused: the nodes it marked are read once it has for `pauseMs`. */
  private armPause(): void {
    if (this.pause !== null) clearTimeout(this.pause)
    this.pauseEnd ??= waiting()
    this.pause = setTimeout(() => {
      this.pause = null
      for (const root of this.marked) this.due.add(root)
      this.marked.clear()
      this.work()
      this.pauseEnd?.resolve()
      this.pauseEnd = null
    }, this.pauseMs)
  }

  /** Reads the due nodes, one at a time, unless a read runs already. */
  private work(): void {
    if (this.working !== null || this.stopped || this.due.size === 0) return
    this.working = this.readDue().finally(() => {
      this.working = null
      this.work()
    })
  }

  private async readDue(): Promise<void> {
    const removed = await this.removedDevices()
    for (let root = firstOf(this.due); root !== undefined && !this.stopped; root = firstOf(this.due)) {
      this.due.delete(root)
      try {
        await this.check(root, removed)
      } catch (err) {
        console.error('[publish] reading a published node again failed:', err)
      }
      await nextUnit()
    }
  }

  /** The devices this computer knows a removal of, whose blocks are signed again. */
  private async removedDevices(): Promise<ReadonlySet<string>> {
    try {
      return new Set((await this.o.identity.knownRemovals()).map((removal) => removal.subject))
    } catch (err) {
      console.error('[publish] the known removals could not be read:', err)
      return new Set()
    }
  }

  /** Reads node `root` again (4.6): whether it left the notes, else its state against what the instance holds. */
  private async check(root: string, removed: ReadonlySet<string>): Promise<void> {
    const kept = this.roots.get(root)
    const open = this.o.getCtx()
    if (kept === undefined || open === null) return
    const mark = await inLine(open, () => {
      const ctx = this.o.getCtx()
      return ctx === null ? undefined : markOf(ctx.db, root)
    })
    if (mark === undefined) return
    this.leave(root, kept, leftOf(mark))
    if (kept.left !== null || kept.unlisted) return
    const found = await this.compared(root, kept, removed)
    if (found === null || this.roots.get(root) !== kept) return
    // A write that named the node while it was read leaves it changed until the next pause reads it.
    const state = this.marked.has(root) && kept.state === 'changed' ? 'changed' : found.state
    const moved = state !== kept.state || found.title !== kept.title
    kept.state = state
    kept.title = found.title
    if ((this.membersOf.get(root)?.length ?? 0) === 0 && found.held.length > 0) {
      // The write waits its turn among the calls' writes and runs in units: a call may have written the node's blocks, or taken it down, by then.
      const wrote = await setFirstMembers(this.o.db, root, found.held)
      if (!wrote || this.roots.get(root) !== kept) return
      this.setMembersOf(root, found.held)
    }
    settleRoot(this.o.db, root, { state, title: found.title, checkedAt: this.clock() })
    if (moved) this.tell()
  }

  /** The node read in units and compared with the instance's copy. Null when the read didn't end: a write changing it waits for the next pause. */
  private async compared(root: string, kept: Kept, removed: ReadonlySet<string>): Promise<Found | null> {
    const owner: Owner = { domain: kept.domain, author: kept.author }
    const watch = this.watch()
    const read = await readNode(this.o.getCtx, root, {
      author: kept.author,
      isPublished: (id) => holdsPublished(this.o.db, owner, id),
      publishedAt: this.clock(),
      touched: watch.touched,
    }).finally(watch.stop)
    if (!read.ok) {
      if (read.reason === 'changed-while-reading') {
        this.marked.add(root)
        this.armPause()
      }
      return null
    }
    const went = [...(this.membersOf.get(root) ?? []), ...read.value.heldBack]
    const receipts = await readReceiptsAt(this.o.db, owner, [...read.value.members, ...went])
    // What nobody can open and no release can change is neither in step nor behind.
    const down = takedownOf(this.o.db, owner, root) !== null
    const differs = !down && (await this.differs(root, read.value.bodies, receipts, went, removed))
    return {
      state: down ? 'taken-down' : differs ? 'changed' : 'in-step',
      title: nodeName(this.o.getCtx()?.db, root, read.value.bodies[0]?.content ?? ''),
      held: [...read.value.members, ...read.value.heldBack].filter((id) => receipts.has(id)),
    }
  }

  /**
   * Whether the bodies differ from what the instance holds, by section 4.5's
   * table: a body a time, in units of `PUBLISH_UNIT_MS`, so a large node holds
   * the main process 20 ms at a stretch, and the first difference ends it. A
   * block that went public with the node and that it no longer reaches is a
   * difference too, unless another published node holds it.
   */
  private async differs(
    root: string,
    bodies: readonly PublishedBlock[],
    receipts: ReadonlyMap<string, Receipt>,
    went: readonly string[],
    removed: ReadonlySet<string>,
  ): Promise<boolean> {
    // Only a node published on the same instance by the same author keeps a copy there.
    const owner = this.roots.get(root)
    const sameOwner = (other: string): boolean => {
      const kept = this.roots.get(other)
      return owner !== undefined && kept?.domain === owner.domain && kept.author === owner.author
    }
    const heldElsewhere = (id: string): boolean => (this.members.get(id) ?? []).some((other) => other !== root && sameOwner(other))
    const isRemoved = (device: PublicKeyHex): boolean => removed.has(device)
    let until = performance.now() + PUBLISH_UNIT_MS
    for (const body of bodies) {
      const one = compare([body], receipts, [], heldElsewhere, isRemoved)
      if (one.send.length + one.resign.length > 0) return true
      if (performance.now() >= until) {
        await nextUnit()
        until = performance.now() + PUBLISH_UNIT_MS
      }
    }
    const reached = new Set(bodies.map((body) => body.id))
    const unreached = went.filter((id) => !reached.has(id))
    return compare([], receipts, unreached, heldElsewhere, isRemoved).gone.length > 0
  }

  /** A reconcile a reload asked for: now, or a minute after the last one that a reload asked for. */
  private reconcileSoon(): void {
    if (this.reconcileTimer !== null || this.stopped) return
    const wait = Math.max(0, this.lastAsked + RECONCILE_EVERY_MS - performance.now())
    this.reconcileTimer = setTimeout(() => {
      this.reconcileTimer = null
      this.lastAsked = performance.now()
      void this.reconcile()
    }, wait)
  }

  private async reconcileAll(): Promise<PublishingResult> {
    const person = this.o.person()
    if (person === null) return { ok: false, reason: 'no-identity' }
    const domains = new Set([...this.o.domains(), ...[...this.roots.values()].map((kept) => kept.domain)])
    let first = DONE
    for (const domain of domains) {
      const done = await this.reconcileOn(domain, person)
      if (!done.ok && first.ok) first = done
    }
    this.queueAll()
    return first
  }

  private async reconcileOn(domain: string, person: PublicKeyHex): Promise<PublishingResult> {
    const client = this.o.clientFor(domain)
    const journaled = readJournal(this.o.db).filter((entry) => entry.domain === domain && entry.author === person)
    const { db, getCtx, identity, card } = this.o
    const on: Sender = { db, getCtx, identity, client, author: person, clock: this.clock, ...(card === undefined ? {} : { card }) }
    const listed = await refreshReceipts(on)
    // A call cut short and settled now took its node down or back: what the cache holds of it.
    for (const entry of journaled) this.reread(entry.root)
    if (!listed.ok) return listed
    for (const kept of this.roots.values()) if (kept.domain === domain) kept.unlisted = false
    const author = await client.readAuthor({ params: { author: person } })
    if (!author.ok) return failure(author.code, domain)
    this.handles.set(domain, author.value.name ?? null)
    const carried = await this.carryRemovals(client, person)
    if (!carried.ok) return carried
    return this.carryCard(client, author.value.profile)
  }

  /** The removals both ways (D19): the ones the instance holds merged once they verify, and each one this computer knows that it lacks sent. */
  private async carryRemovals(client: PublishClient, person: PublicKeyHex): Promise<PublishingResult> {
    const held = await client.readDevices({ params: { person } })
    if (!held.ok) return failure(held.code, client.domain)
    await this.o.identity.learnRemovals(held.value.removals)
    const there = new Set(held.value.removals.map((removal) => removal.subject))
    for (const removal of await this.o.identity.knownRemovals()) {
      if (there.has(removal.subject)) continue
      const sent = await client.removeDevice({ params: { person, device: removal.subject }, body: removal })
      if (!sent.ok) return failure(sent.code, client.domain)
    }
    return DONE
  }

  /** The display name's card uploaded when the instance holds none or an earlier one (4.8). */
  private async carryCard(client: PublishClient, held: SignedProfile | undefined): Promise<PublishingResult> {
    const card = this.o.card?.() ?? null
    if (card === null) return DONE
    if (held !== undefined && (canonicalJson(held) === canonicalJson(card) || laterProfile(card, held) !== card)) return DONE
    const sent = await client.writeBlocks({ body: { profile: card } })
    return sent.ok ? DONE : failure(sent.code, client.domain)
  }
}

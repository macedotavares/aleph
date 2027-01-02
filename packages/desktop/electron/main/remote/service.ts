// The reading service of one workspace (docs/plans/n5-remote-nodes.md, §4.4,
// D15, D18 and D38): what the channels of other people's nodes call. A row's
// look answers the cache at once, and the service decides whether the instance
// is asked again: a copy younger than `FRESH_MS` is shown without asking, and
// an instance that didn't answer is asked nothing for
// `QUIET_AFTER_FAILURE_MS`. A press of "Check for changes" waits for its read,
// whatever the copy's age, and reads at most once in `CHECK_AGAIN_MS`.
// One read runs for a node at a time, at most `AT_ONCE_INSTANCE` for one
// instance and `AT_ONCE_ALL` in all; the others wait their turn in the order
// asked. Nothing is asked of an instance the reader hasn't said yes to.
//
// The app's own reads about a node answer from an index of it (`indexes.ts`),
// which the same reads of the instance keep up to date, by the same rules.
//
// `remote.db` opens at the first look that needs it, so a workspace with no
// reference never has one, and the nodes nobody looked at in `KEEP_DAYS` go
// then. The service closes once the reads under way, the indexes being made and
// the cache's writes have ended.

import type { Database as Db } from 'better-sqlite3'
import {
  AT_ONCE_ALL,
  AT_ONCE_INSTANCE,
  CHECK_AGAIN_MS,
  FRESH_MS,
  KEEP_DAYS,
  QUIET_AFTER_FAILURE_MS,
  UNDER_PAGE,
  type RemoteCheck,
  type RemoteHead,
  type RemoteReference,
  type RemoteResolved,
  type RemoteUnder,
  type RemoteView,
} from '@aleph/shared'
import { lineEnded } from '../published/units.js'
import type { Ctx } from '../services/context.js'
import type { ClientOf } from './client.js'
import type { Own } from './own.js'
import { indexesHere, type IndexBuilds } from './index-builds.js'
import { NodeIndexes, type Ask, type NodeChange } from './indexes.js'
import { showsCopy, type ListEnd } from './kept-node.js'
import { contentOf, headOf, readHead, readUnder, underOf, type Reader, type UnderRead } from './read.js'
import { resolve } from './resolve.js'
import { blockOf, childrenOf, dropUnasked, nodeOf, openRemoteDb, touchNode } from './store.js'

const DAY_MS = 24 * 60 * 60_000

/** The instances the reader said yes to, kept in the workspace's settings (`allowed.ts`). */
export interface YesList {
  all(): Record<string, boolean>
  allowed(domain: string): boolean
  allow(domain: string, yes: boolean): void
}

export interface RemoteOptions {
  /** The workspace's index folder, where `remote.db` is made. */
  dir: string
  clientOf: ClientOf
  /** The app's clock, in Unix milliseconds. */
  now: () => number
  /** The reader's own live block for a reference, or null (D21). */
  own: Own
  yes: YesList
  /** Hears each reference whose kept copy or state a read changed. */
  changed: (reference: RemoteReference) => void
  /** Hears the ids that read differently in the index of a newer copy. */
  rowsChanged: (change: NodeChange) => void
  /** Makes the indexes of nodes; on this process with none given, as in the tests. */
  builds?: IndexBuilds
}

export interface RemoteService {
  /** `remote:state`. */
  state(): RemoteView
  /** `remote:resolve`: the reference a text names. A text that becomes one is the reader's yes to its instance. */
  resolve(text: string): Promise<RemoteResolved>
  /** `remote:head`: what the row shows now, with one read started when the copy is due. */
  head(reference: RemoteReference): RemoteHead
  /** `remote:check`: one read of the node's own block, waited for, and what it changed. */
  check(reference: RemoteReference): Promise<RemoteCheck>
  /** `remote:under`: `UNDER_PAGE` rows under block `parentId` from place `from`, read first when they are due. */
  under(reference: RemoteReference, parentId: string, from: number): Promise<RemoteUnder>
  /** Answers `read` from the index that holds the remote id `id`, or `none` when there is none to be had now (`indexes.ts`). */
  answer<T>(id: string, ask: Ask, read: (ctx: Ctx) => T | Promise<T>, none: () => T | Promise<T>): Promise<T>
  /** The same from an index open now, for a call that can't wait; null with none. */
  answerNow<T>(id: string, read: (ctx: Ctx) => T): T | null
  /** The ids `ids` in groups, each of which one open index holds; an id that none holds is alone. */
  together(ids: readonly string[]): string[][]
  /** `remote:allow`: the reader's answer for an instance, and the view it leaves. */
  allow(domain: string, yes: boolean): RemoteView
  /** Waits for every read under way and waiting, and every index being made. */
  idle(): Promise<void>
  /** Stops taking reads, waits for those under way and closes the cache. */
  close(): Promise<void>
}

/** A read waiting for its turn. */
interface Waiting {
  domain: string
  start: () => void
  drop: () => void
}

const NONE: RemoteUnder = { fields: [], rows: [], total: 0, over: 'none' }
const keyOf = ({ author, id }: RemoteReference): string => `${author}/${id}`

/** What a row shows for an instance the reader hasn't said yes to: no text of the node, and no request. */
const notAllowed = (reference: RemoteReference): RemoteHead => ({ reference, state: 'not-allowed', row: null, name: null, author: null, readAt: null })

/** A head as a read's change is judged: the time of the read alone is no change. */
const shownOf = (head: RemoteHead): string => JSON.stringify({ ...head, readAt: null })

/**
 * The reads waiting and under way: one for a key at a time, at most
 * `AT_ONCE_INSTANCE` for one instance and `AT_ONCE_ALL` in all, started in the
 * order asked. A read of an instance that went quiet while it waited, or of a
 * service that closed, is dropped.
 */
class Turns {
  private readonly reads = new Map<string, Promise<unknown>>()
  private readonly waiting: Waiting[] = []
  private readonly running = new Map<string, number>()
  private runningAll = 0

  constructor(private readonly dropped: (domain: string) => boolean) {}

  /**
   * Runs `work`, a read at `domain`, when it has room, and answers what it
   * answered, or null when it was dropped. A read asked again under the same
   * `key` while one is under way is that read.
   */
  run<T>(key: string, domain: string, work: () => Promise<T>): Promise<T | null> {
    const under = this.reads.get(key) as Promise<T | null> | undefined
    if (under !== undefined) return under
    const read = new Promise<T | null>((answer, fail) => {
      this.waiting.push({
        domain,
        drop: () => {
          answer(null)
        },
        start: () => {
          this.started(domain, 1)
          work()
            .then(answer, fail)
            .finally(() => {
              this.started(domain, -1)
              this.pump()
            })
        },
      })
    }).finally(() => this.reads.delete(key))
    this.reads.set(key, read)
    this.pump()
    return read
  }

  private started(domain: string, by: number): void {
    this.running.set(domain, (this.running.get(domain) ?? 0) + by)
    this.runningAll += by
  }

  /** Starts each waiting read that has room, in the order asked, and drops those `dropped` names. */
  pump(): void {
    for (let i = 0; i < this.waiting.length && this.runningAll < AT_ONCE_ALL; ) {
      const next = this.waiting[i]
      if (next === undefined) break
      if (this.dropped(next.domain)) {
        this.waiting.splice(i, 1)
        next.drop()
      } else if ((this.running.get(next.domain) ?? 0) < AT_ONCE_INSTANCE) {
        this.waiting.splice(i, 1)
        next.start()
      } else i++
    }
  }

  /** Waits until no read is under way or waiting. */
  async idle(): Promise<void> {
    while (this.reads.size > 0) await Promise.allSettled([...this.reads.values()])
  }
}

class RemoteReading implements RemoteService {
  private db: Db | null = null
  private dropping: Promise<void> = Promise.resolve()
  private closed = false
  private readonly turns = new Turns((domain) => this.closed || this.quiet(domain))
  /** When each instance that failed to answer may be asked again. */
  private readonly quietUntil = new Map<string, number>()
  /** When each node was last asked for, answered or not, which "Check for changes" waits on. */
  private readonly askedAt = new Map<string, number>()
  /** The `over` of the last read of a block's rows, which the cache doesn't keep. */
  private readonly lastOver = new Map<string, RemoteUnder['over']>()
  /** How the last read of each block's rows left its list, with the fingerprint the block had then, for the indexes. */
  private readonly listEnds = new Map<string, { fingerprint: string | null; end: ListEnd }>()
  /** The reader's answers for instances that the settings may still be waiting to write. */
  private readonly said = new Map<string, boolean>()
  private readonly reader: Reader
  private readonly builds: IndexBuilds
  private readonly indexes = new NodeIndexes({
    db: () => this.opened(),
    allowed: (domain) => this.mayRead(domain),
    due: (reference, blockId) => this.indexDue(reference, blockId),
    read: (reference, blockId) => this.readForIndex(reference, blockId),
    endOf: (reference, blockId, fingerprint) => {
      const last = this.listEnds.get(`${keyOf(reference)}/${blockId}`)
      return last?.fingerprint === fingerprint ? last.end : undefined
    },
    build: (copy) => this.builds.build(copy),
    changed: (change) => {
      this.o.rowsChanged(change)
    },
    failed: indexFailed,
  })

  constructor(private readonly o: RemoteOptions) {
    this.reader = { clientOf: o.clientOf, now: o.now }
    this.builds = o.builds ?? indexesHere
  }

  private opened(): Db {
    if (this.db !== null) return this.db
    const db = openRemoteDb(this.o.dir)
    this.db = db
    this.dropping = dropUnasked(db, this.o.now() - KEEP_DAYS * DAY_MS)
    return db
  }

  /** Whether the service closed, read afresh after a wait. */
  private stopped(): boolean {
    return this.closed
  }

  /** Whether the reader said yes to the instance at `domain`, and the workspace is still open. */
  private mayRead(domain: string): boolean {
    const said = this.said.get(domain)
    const kept = this.o.yes.allowed(domain)
    // Once the settings hold the answer they are asked alone, since another of the reader's computers may change it.
    if (said === kept) this.said.delete(domain)
    return !this.closed && (said ?? kept)
  }

  private quiet(domain: string): boolean {
    return (this.quietUntil.get(domain) ?? -Infinity) > this.o.now()
  }

  /** Keeps an instance that didn't answer quiet for a while. */
  private failedAt(domain: string, state: string): void {
    if (state === 'unreachable') this.quietUntil.set(domain, this.o.now() + QUIET_AFTER_FAILURE_MS)
  }

  /** Tells the windows about `reference` when its head differs from `before`. */
  private tellIfChanged(db: Db, reference: RemoteReference, before: string): void {
    if (!this.closed && shownOf(headOf(db, reference)) !== before) this.o.changed(reference)
  }

  /** Whether the node's copy is due a read: never read, or older than `FRESH_MS`. */
  private due(db: Db, reference: RemoteReference, now: number): boolean {
    const readAt = nodeOf(db, reference.author, reference.id)?.readAt ?? null
    return readAt === null || now - readAt >= FRESH_MS
  }

  /** Whether the node was read, or is being read, less than `CHECK_AGAIN_MS` ago. */
  private readLately(db: Db, reference: RemoteReference, now: number): boolean {
    const readAt = nodeOf(db, reference.author, reference.id)?.readAt ?? -Infinity
    return now - Math.max(readAt, this.askedAt.get(keyOf(reference)) ?? -Infinity) < CHECK_AGAIN_MS
  }

  /**
   * Reads the node's own block when it has its turn, and tells the windows of a
   * change. With `tree`, a node whose rows were read before has them read again
   * too, since a row its author changed changes nothing in the node's own block.
   * Null when the read was dropped.
   */
  private read(db: Db, reference: RemoteReference, domain: string, tree = false): Promise<true | null> {
    const now = this.o.now()
    this.asked(reference, now)
    const before = shownOf(headOf(db, reference))
    return this.turns.run(keyOf(reference), domain, async () => {
      const read = await readHead(db, reference, this.reader)
      if (tree && read.state === 'shown' && nodeOf(db, reference.author, reference.id)?.treeReadAt != null)
        await readUnder(db, reference, reference.id, this.reader)
      this.failedAt(domain, read.state)
      this.tellIfChanged(db, reference, before)
      this.renewIndexes(reference).catch(indexFailed)
      return true as const
    })
  }

  /** Remembers that the node was asked for now, forgetting the times too old to hold a check back. */
  private asked(reference: RemoteReference, now: number): void {
    for (const [key, at] of this.askedAt) if (now - at >= CHECK_AGAIN_MS) this.askedAt.delete(key)
    this.askedAt.set(keyOf(reference), now)
  }

  state(): RemoteView {
    return { on: true, instances: this.o.yes.all() }
  }

  async resolve(text: string): Promise<RemoteResolved> {
    const answer = await resolve(text, { clientOf: this.o.clientOf, own: this.o.own })
    if (answer.ok && !this.closed) this.allow(answer.reference.domain, true)
    return answer
  }

  /**
   * A look at a node: what the cache shows of it now and the domain a read
   * would ask. Null with the service closed or no yes for its instance.
   */
  private look(reference: RemoteReference): { db: Db; now: number; shown: RemoteHead; domain: string } | null {
    if (!this.mayRead(reference.domain)) return null
    const db = this.opened()
    const now = this.o.now()
    touchNode(db, reference.author, reference.id, now)
    return { db, now, shown: headOf(db, reference), domain: domainOf(db, reference) }
  }

  head(reference: RemoteReference): RemoteHead {
    const look = this.look(reference)
    if (look === null) return notAllowed(reference)
    const { db, now, shown, domain } = look
    // An instance left alone shows the copy, and a node never read shows that it can't be read yet.
    if (this.quiet(domain)) return shown.readAt === null && shown.row === null && shown.state === 'reading' ? { ...shown, state: 'unreachable' } : shown
    if (this.due(db, reference, now)) void this.read(db, reference, domain)
    return shown
  }

  async check(reference: RemoteReference): Promise<RemoteCheck> {
    const refused: RemoteCheck = { head: notAllowed(reference), outcome: 'failed' }
    const look = this.look(reference)
    if (look === null) return refused
    const { db, now, shown, domain } = look
    // A read that brought nothing is no read, so the instance's quiet time answers for it.
    if (shown.state !== 'unreachable' && this.readLately(db, reference, now)) return { head: shown, outcome: 'again' }
    const before = contentOf(db, reference)
    const ran = this.quiet(domain) ? null : await this.read(db, reference, domain, true)
    // The service may have closed while the read waited.
    if (this.stopped()) return refused
    const head = headOf(db, reference)
    // An instance left alone, or one that went quiet as the check waited its turn, is asked nothing.
    if (ran === null) return { head: unanswered(head), outcome: 'failed' }
    // Every other state a read leaves draws a line under the row.
    if (head.state !== 'shown') return { head, outcome: 'failed' }
    // What the author changed. A node never read before has no copy for the read to differ from.
    const changed = shown.readAt !== null && contentOf(db, reference) !== before
    // A row under the node changes nothing its head shows, so the read told the windows nothing: they are told here, and ask its rows again.
    if (changed && shownOf(head) === shownOf(shown)) this.o.changed(reference)
    return { head, outcome: changed ? 'changed' : 'same' }
  }

  /** Reads block `parentId` of the node and the rows under it when it has its turn. Null when the read was dropped, or the service closed as it waited. */
  private async readRows(db: Db, reference: RemoteReference, parentId: string, domain: string): Promise<UnderRead | null> {
    const key = `${keyOf(reference)}/${parentId}`
    const before = shownOf(headOf(db, reference))
    const read = await this.turns.run(key, domain, () => readUnder(db, reference, parentId, this.reader))
    if (read === null || this.stopped()) return null
    this.failedAt(domain, read.state)
    this.tellIfChanged(db, reference, before)
    if (read.over === 'none') this.lastOver.delete(key)
    else this.lastOver.set(key, read.over)
    this.keepEnd(db, reference, parentId, read)
    return read
  }

  /** Remembers how a read of a block's rows left its list. One that brought nothing says so only of a list with no row kept. */
  private keepEnd(db: Db, { author, id }: RemoteReference, parentId: string, read: UnderRead | null): void {
    const unread = read === null || read.state === 'unreachable'
    if (unread && childrenOf(db, author, parentId).length > 0) return
    const end = unread ? 'unread' : read.over === 'none' ? 'whole' : read.over
    this.listEnds.set(`${author}/${id}/${parentId}`, { fingerprint: blockOf(db, author, parentId)?.fingerprint ?? null, end })
  }

  /** Whether the copy an index was made from is due a read: the node's, by when its rows were read, or when it was asked for with nothing to show. */
  private indexDue(reference: RemoteReference, blockId: string): boolean {
    if (!this.mayRead(reference.domain)) return false
    const db = this.opened()
    if (this.quiet(domainOf(db, reference))) return false
    const now = this.o.now()
    if (blockId !== reference.id) return rowsDue(db, reference, blockId, now)
    const node = nodeOf(db, reference.author, reference.id)
    const readAt = node === null ? null : showsCopy(node.state) ? node.treeReadAt : node.readAt
    return readAt === null || now - readAt >= FRESH_MS
  }

  /** A read for an index: the rows under a block into the cache, and the open indexes made again from it. An instance left alone is asked nothing. */
  private async readForIndex(reference: RemoteReference, blockId: string): Promise<void> {
    if (!this.mayRead(reference.domain)) return
    const db = this.opened()
    touchNode(db, reference.author, reference.id, this.o.now())
    const domain = domainOf(db, reference)
    const read = this.quiet(domain) ? null : await this.readRows(db, reference, blockId, domain)
    if (this.stopped()) return
    if (read === null) this.keepEnd(db, reference, blockId, null)
    await this.renewIndexes(reference)
  }

  /** Makes the open indexes of the author's nodes again, where what is kept of them changed: a row of one can be a node of its own. */
  private renewIndexes({ author }: RemoteReference): Promise<void> {
    return this.indexes.refresh((open) => open.author === author)
  }

  answer<T>(id: string, ask: Ask, read: (ctx: Ctx) => T | Promise<T>, none: () => T | Promise<T>): Promise<T> {
    return this.indexes.answer(id, ask, read, none)
  }

  answerNow<T>(id: string, read: (ctx: Ctx) => T): T | null {
    return this.indexes.answerNow(id, read)
  }

  together(ids: readonly string[]): string[][] {
    return this.indexes.together(ids)
  }

  async under(reference: RemoteReference, parentId: string, from: number): Promise<RemoteUnder> {
    if (!this.mayRead(reference.domain)) return NONE
    const db = this.opened()
    const now = this.o.now()
    touchNode(db, reference.author, reference.id, now)
    const key = `${keyOf(reference)}/${parentId}`
    const domain = domainOf(db, reference)
    let found: RemoteUnder | null = null
    if (!this.quiet(domain) && rowsDue(db, reference, parentId, now)) {
      const read = await this.readRows(db, reference, parentId, domain)
      if (read !== null) {
        found = { fields: read.fields, rows: read.rows, total: read.total, over: read.over }
        this.renewIndexes(reference).catch(indexFailed)
      }
    }
    if (this.stopped()) return NONE
    found ??= { ...underOf(db, reference, parentId), over: this.lastOver.get(key) ?? 'none' }
    // Past a limit, the rows this look holds are all it can show, so they count as the whole list and its last page ends it.
    const total = found.over === 'none' ? found.total : Math.min(found.total, found.rows.length)
    return { ...found, total, rows: found.rows.slice(from, from + UNDER_PAGE) }
  }

  allow(domain: string, yes: boolean): RemoteView {
    this.o.yes.allow(domain, yes)
    this.said.set(domain, yes)
    this.indexes.refresh((open) => open.domain === domain).catch(indexFailed)
    // The list may be written in the workspace's turn, so the view carries the answer itself.
    return { on: true, instances: { ...this.o.yes.all(), [domain]: yes } }
  }

  async idle(): Promise<void> {
    await this.turns.idle()
    await this.indexes.idle()
    await this.dropping
  }

  async close(): Promise<void> {
    this.closed = true
    this.indexes.close()
    this.builds.stop()
    this.turns.pump()
    await this.idle()
    const { db } = this
    if (db === null) return
    await lineEnded(db)
    db.close()
    this.db = null
  }
}

/** Logs that an index couldn't be made, by the error's name alone: a message could hold the author's text. */
function indexFailed(error: unknown): void {
  console.error(`[remote] an index could not be made (${error instanceof Error ? error.name : 'unknown'})`)
}

/** A head as it stands when its instance can't be asked: a copy, or a node never read, says it didn't answer. */
const unanswered = (head: RemoteHead): RemoteHead => (head.state === 'shown' || head.state === 'reading' ? { ...head, state: 'unreachable' } : head)

/** The domain a read of the node asks: the one that answered last, else the reference's own. */
const domainOf = (db: Db, reference: RemoteReference): string => nodeOf(db, reference.author, reference.id)?.domain ?? reference.domain

/** Whether the rows under block `parentId` are due a read: never read, read longer ago than `FRESH_MS`, or listed and not kept. */
function rowsDue(db: Db, reference: RemoteReference, parentId: string, now: number): boolean {
  const root = parentId === reference.id
  const readAt = root ? (nodeOf(db, reference.author, reference.id)?.treeReadAt ?? null) : (blockOf(db, reference.author, parentId)?.readAt ?? null)
  if (readAt === null || now - readAt >= FRESH_MS) return true
  const kept = blockOf(db, reference.author, parentId)?.signed
  const listed = kept == null ? 0 : ((JSON.parse(kept) as { block: { children?: string[] } }).block.children?.length ?? 0)
  return listed > 0 && childrenOf(db, reference.author, parentId).length === 0
}

/** The reading service of the workspace whose index folder is `o.dir`. */
export function makeRemote(o: RemoteOptions): RemoteService {
  return new RemoteReading(o)
}

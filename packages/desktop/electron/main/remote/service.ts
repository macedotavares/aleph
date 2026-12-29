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
// `remote.db` opens at the first look that needs it, so a workspace with no
// reference never has one, and the nodes nobody looked at in `KEEP_DAYS` go
// then. The service closes once the reads under way have ended.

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
import type { ClientOf } from './client.js'
import type { Own } from './own.js'
import { NodeIndexes, type NodeChange } from './indexes.js'
import { contentOf, hasCopy, headOf, readAuthorOf, readHead, readUnder, underOf, type Reader, type UnderRead } from './read.js'
import type { Placed } from './placed.js'
import { resolve } from './resolve.js'
import { blockOf, childrenOf, dropUnasked, nodeOf, openRemoteDb, touchNode } from './store.js'
import { OVER, unreadWords } from './words.js'
import type { Ctx } from '../services/context.js'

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
  /** Whether the reader put the node in their outline, which keeps its text once its author stops sharing it. */
  placed?: Placed
  yes: YesList
  /** Hears each reference whose kept copy or state a read changed. */
  changed: (reference: RemoteReference) => void
  /** Hears the rows of an open index that differ in a newer copy. */
  rowsChanged?: (change: NodeChange) => void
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
  /** The index the app's own reads of the row `id` answer from (`indexes.ts`); with `list`, of the rows under it. Throws when it can't be read. */
  index(id: string, list: boolean): Promise<Ctx>
  /** The index open now that answers for the row `id`, for a call that can't wait; null with none. */
  indexNow(id: string): Ctx | null
  /** `remote:allow`: the reader's answer for an instance, and the view it leaves. */
  allow(domain: string, yes: boolean): RemoteView
  /** Waits for every read under way and waiting. */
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
  /** The words at the end of each list the last read left rows out of, or null where the instance had none to give (`IndexesOptions.endOf`). */
  private readonly listEnds = new Map<string, string | null>()
  private readonly reader: Reader
  private readonly indexes = new NodeIndexes({
    db: () => this.opened(),
    due: (reference, blockId) => {
      const db = this.opened()
      return this.mayRead(reference) && !this.quiet(domainOf(db, reference)) && rowsDue(db, reference, blockId, this.o.now())
    },
    read: async (reference, blockId) => {
      if (!this.mayRead(reference)) return
      const db = this.opened()
      touchNode(db, reference.author, reference.id, this.o.now())
      if (!this.quiet(domainOf(db, reference))) await this.readRows(db, reference, blockId)
    },
    shows: (reference) => this.mayRead(reference) && hasCopy(this.opened(), reference),
    endOf: (reference, blockId) => this.listEnds.get(`${keyOf(reference)}/${blockId}`),
    changed: (change) => this.o.rowsChanged?.(change),
  })

  constructor(private readonly o: RemoteOptions) {
    this.reader = { clientOf: o.clientOf, now: o.now, ...(o.placed === undefined ? {} : { placed: o.placed }) }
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

  private quiet(domain: string): boolean {
    return (this.quietUntil.get(domain) ?? -Infinity) > this.o.now()
  }

  /** Whether the reader said yes to the node's instance, and the workspace is still open. */
  private mayRead(reference: RemoteReference): boolean {
    return !this.closed && this.o.yes.allowed(reference.domain)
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
      if (!this.closed) this.indexes.refresh(reference)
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
    if (answer.ok && !this.closed) this.o.yes.allow(answer.reference.domain, true)
    return answer
  }

  /**
   * A look at a node: what the cache shows of it now and the domain a read
   * would ask. Null with the service closed or no yes for its instance.
   */
  private look(reference: RemoteReference): { db: Db; now: number; shown: RemoteHead; domain: string } | null {
    if (this.closed || !this.o.yes.allowed(reference.domain)) return null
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

  /** Reads block `parentId` of the node and the rows under it when it has its turn; null when the read was dropped. */
  private async readRows(db: Db, reference: RemoteReference, parentId: string): Promise<UnderRead | null> {
    const key = `${keyOf(reference)}/${parentId}`
    const domain = domainOf(db, reference)
    const before = shownOf(headOf(db, reference))
    const read = await this.turns.run(key, domain, async () => {
      const [rows] = await Promise.all([readUnder(db, reference, parentId, this.reader), readAuthorOf(db, reference, this.reader, domain)])
      return rows
    })
    // The service may have closed while the read waited.
    if (this.stopped()) return null
    if (read !== null) {
      this.failedAt(domain, read.state)
      this.tellIfChanged(db, reference, before)
      if (read.over === 'none') this.lastOver.delete(key)
      else this.lastOver.set(key, read.over)
    }
    const end = endAfter(read, domain)
    if (end === undefined) this.listEnds.delete(key)
    else this.listEnds.set(key, end)
    this.indexes.refresh(reference)
    return read
  }

  async index(id: string, list: boolean): Promise<Ctx> {
    return this.indexes.of(id, list)
  }

  indexNow(id: string): Ctx | null {
    return this.indexes.held(id)
  }

  async under(reference: RemoteReference, parentId: string, from: number): Promise<RemoteUnder> {
    if (!this.mayRead(reference)) return NONE
    const db = this.opened()
    const now = this.o.now()
    touchNode(db, reference.author, reference.id, now)
    const key = `${keyOf(reference)}/${parentId}`
    const domain = domainOf(db, reference)
    let found: RemoteUnder | null = null
    if (!this.quiet(domain) && rowsDue(db, reference, parentId, now)) {
      const read = await this.readRows(db, reference, parentId)
      if (read !== null) found = { fields: read.fields, rows: read.rows, total: read.total, over: read.over }
    }
    if (this.stopped()) return NONE
    found ??= { ...underOf(db, reference, parentId), over: this.lastOver.get(key) ?? 'none' }
    // Past a limit, the rows this look holds are all it can show, so they count as the whole list and its last page ends it.
    const total = found.over === 'none' ? found.total : Math.min(found.total, found.rows.length)
    return { ...found, total, rows: found.rows.slice(from, from + UNDER_PAGE) }
  }

  allow(domain: string, yes: boolean): RemoteView {
    this.o.yes.allow(domain, yes)
    if (!yes) this.indexes.letGo(domain)
    // The list may be written in the workspace's turn, so the view carries the answer itself.
    return { on: true, instances: { ...this.o.yes.all(), [domain]: yes } }
  }

  async idle(): Promise<void> {
    await this.turns.idle()
    await this.dropping
  }

  async close(): Promise<void> {
    this.closed = true
    this.turns.pump()
    await this.idle()
    this.indexes.close()
    this.db?.close()
    this.db = null
  }
}

/** A head as it stands when its instance can't be asked: a copy, or a node never read, says it didn't answer. */
const unanswered = (head: RemoteHead): RemoteHead => (head.state === 'shown' || head.state === 'reading' ? { ...head, state: 'unreachable' } : head)

/** The domain a read of the node asks: the one that answered last, else the reference's own. */
const domainOf = (db: Db, reference: RemoteReference): string => nodeOf(db, reference.author, reference.id)?.domain ?? reference.domain

/** What a block's list ends with after `read`, null when the instance had no rows to give and undefined when it gave them all. With its rows kept from before, an instance that didn't answer ends it with nothing. */
function endAfter(read: UnderRead | null, domain: string): string | null | undefined {
  if (read !== null && read.over !== 'none') return OVER[read.over]
  if ((read?.rows.length ?? 0) > 0) return undefined
  return read === null || read.state === 'unreachable' ? unreadWords(domain) : null
}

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

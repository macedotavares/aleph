// The reading service of one workspace (docs/plans/n5-remote-nodes.md, §4.4,
// D15, D18 and D38): what the channels of other people's nodes call. A row's
// look answers the cache at once, and the service decides whether the instance
// is asked again: a copy younger than `FRESH_MS` is shown without asking, a
// press of "Check for changes" reads at most once in `CHECK_AGAIN_MS`, and an
// instance that didn't answer is asked nothing for `QUIET_AFTER_FAILURE_MS`.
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
  type RemoteHead,
  type RemoteReference,
  type RemoteResolved,
  type RemoteUnder,
  type RemoteView,
} from '@aleph/shared'
import type { ClientOf } from './client.js'
import type { Own } from './own.js'
import { headOf, readHead, readUnder, underOf, type Reader } from './read.js'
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
}

export interface RemoteService {
  /** `remote:state`. */
  state(): RemoteView
  /** `remote:resolve`: the reference a text names. A text that becomes one is the reader's yes to its instance. */
  resolve(text: string): Promise<RemoteResolved>
  /** `remote:head`: what the row shows now, with one read started when the copy is due. */
  head(reference: RemoteReference, fresh?: boolean): RemoteHead
  /** `remote:under`: `UNDER_PAGE` rows under block `parentId` from place `from`, read first when they are due. */
  under(reference: RemoteReference, parentId: string, from: number): Promise<RemoteUnder>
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
  private readonly reader: Reader

  constructor(private readonly o: RemoteOptions) {
    this.reader = { clientOf: o.clientOf, now: o.now }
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

  /** Keeps an instance that didn't answer quiet for a while. */
  private failedAt(domain: string, state: string): void {
    if (state === 'unreachable') this.quietUntil.set(domain, this.o.now() + QUIET_AFTER_FAILURE_MS)
  }

  /** Tells the windows about `reference` when its head differs from `before`. */
  private tellIfChanged(db: Db, reference: RemoteReference, before: string): void {
    if (!this.closed && shownOf(headOf(db, reference)) !== before) this.o.changed(reference)
  }

  /** Whether the node's copy is due a read: never read, older than `FRESH_MS`, or a check asked for past `CHECK_AGAIN_MS`. */
  private due(db: Db, reference: RemoteReference, fresh: boolean, now: number): boolean {
    const readAt = nodeOf(db, reference.author, reference.id)?.readAt ?? null
    if (readAt === null || now - readAt >= FRESH_MS) return true
    const last = Math.max(readAt, this.askedAt.get(keyOf(reference)) ?? -Infinity)
    return fresh && now - last >= CHECK_AGAIN_MS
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

  head(reference: RemoteReference, fresh = false): RemoteHead {
    if (this.closed || !this.o.yes.allowed(reference.domain)) return notAllowed(reference)
    const db = this.opened()
    const now = this.o.now()
    touchNode(db, reference.author, reference.id, now)
    const shown = headOf(db, reference)
    const domain = domainOf(db, reference)
    // An instance left alone shows the copy, and a node never read shows that it can't be read yet.
    if (this.quiet(domain)) return shown.readAt === null && shown.row === null && shown.state === 'reading' ? { ...shown, state: 'unreachable' } : shown
    if (!this.due(db, reference, fresh, now)) return shown
    this.asked(reference, now)
    const before = shownOf(shown)
    void this.turns.run(keyOf(reference), domain, async () => {
      const read = await readHead(db, reference, this.reader)
      this.failedAt(domain, read.state)
      this.tellIfChanged(db, reference, before)
    })
    return shown
  }

  async under(reference: RemoteReference, parentId: string, from: number): Promise<RemoteUnder> {
    if (this.closed || !this.o.yes.allowed(reference.domain)) return NONE
    const db = this.opened()
    const now = this.o.now()
    touchNode(db, reference.author, reference.id, now)
    const key = `${keyOf(reference)}/${parentId}`
    const domain = domainOf(db, reference)
    let found: RemoteUnder | null = null
    if (!this.quiet(domain) && rowsDue(db, reference, parentId, now)) {
      const before = shownOf(headOf(db, reference))
      const read = await this.turns.run(key, domain, () => readUnder(db, reference, parentId, this.reader))
      // The service may have closed while the read waited.
      if (read !== null && !this.stopped()) {
        this.failedAt(domain, read.state)
        this.tellIfChanged(db, reference, before)
        found = { fields: read.fields, rows: read.rows, total: read.total, over: read.over }
        if (read.over === 'none') this.lastOver.delete(key)
        else this.lastOver.set(key, read.over)
      }
    }
    if (this.stopped()) return NONE
    found ??= { ...underOf(db, reference, parentId), over: this.lastOver.get(key) ?? 'none' }
    return { ...found, rows: found.rows.slice(from, from + UNDER_PAGE) }
  }

  allow(domain: string, yes: boolean): RemoteView {
    this.o.yes.allow(domain, yes)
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
    this.db?.close()
    this.db = null
  }
}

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

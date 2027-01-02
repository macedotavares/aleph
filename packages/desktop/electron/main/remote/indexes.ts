// The indexes of other people's nodes that are open now (`node-index.ts`), and
// which of them answers for an id (docs/plans/network-2-links.md, section 8).
// An id says whose node it is and not which node it was reached through, so any
// open index that holds it answers, the node's own before one it is a row of.
// With none open, one is made from the copy in `remote.db`, and with no copy
// there the node is read from its instance first, when the call can wait.
//
// A kept copy answers at once and is read again behind it when it is due (the N5
// plan's D15). Once a read changed what is kept, the index is made again, and
// `changed` hears the ids that read differently, which the windows take as any
// change of the workspace.
//
// At most `INDEXES_OPEN` stay open, and the one that answered longest ago goes
// first. An index that is answering when it goes is closed once it has answered.

import type { Database as Db } from 'better-sqlite3'
import { remoteAuthorOf, remotePropertiesId, remoteRowId, remoteRowOf, type RemoteAuthorId, type RemoteReference } from '@aleph/shared'
import type { Ctx } from '../services/context.js'
import { keptNode, nodesKeeping, showsCopy, stateFor, type KeptCopy, type ListEnd } from './kept-node.js'
import { openIndex, type IndexBuilt, type NodeCopy, type NodeHeadings } from './node-index.js'

/** How many indexes stay open. */
const INDEXES_OPEN = 12
/** How many of an author's nodes are opened in search of one that holds a row, or names a tag or a property, as a tab kept from the last launch may. */
const LOOK_IN = 5

export interface IndexesOptions {
  db: () => Db
  /** Whether the reader said yes to the instance at `domain`. */
  allowed: (domain: string) => boolean
  /** Whether the copy of the node, or of the rows under one of its blocks, is due a read. */
  due: (reference: RemoteReference, blockId: string) => boolean
  /** Reads block `blockId` of the node and the rows under it into `remote.db`, when the instance may be asked, and makes the open indexes again that it changed. */
  read: (reference: RemoteReference, blockId: string) => Promise<void>
  /** How the last read of a block's rows left its list. */
  endOf: (reference: RemoteReference, blockId: string, fingerprint: string | null) => ListEnd | undefined
  /** Makes a node's index from its copy (`index-builds.ts`). */
  build: (copy: NodeCopy) => Promise<IndexBuilt>
  /** Hears the ids that read differently in an index made again. */
  changed: (change: NodeChange) => void
  failed: (error: unknown) => void
}

/** The ids that differ between two copies of a node, and the lists whose rows do: by the rows above them, and each changed row's properties. */
export interface NodeChange {
  blocks: string[]
  lists: string[]
}

/** How a call asks for an index. */
export interface Ask {
  /** The call reads the rows under the id, which are read from the instance when they never were. */
  rows: boolean
  /** The call may wait for the instance. One that may not is answered from what is kept, and the change that follows the read brings the rest. */
  wait: boolean
}

/** One open index, closed when it is let go and nothing reads it. */
class Open {
  private reading = 0
  gone = false

  constructor(
    readonly reference: RemoteReference,
    readonly ctx: Ctx,
    readonly copy: Pick<KeptCopy, 'shown' | 'waiting' | 'mark'> & Rows,
    /** Whether its instance had the reader's yes as it was made. */
    readonly allowed: boolean,
  ) {}

  async answer<T>(read: (ctx: Ctx) => T | Promise<T>): Promise<T> {
    this.reading += 1
    try {
      return await read(this.ctx)
    } finally {
      this.reading -= 1
      this.end()
    }
  }

  letGo(): void {
    this.gone = true
    this.end()
  }

  private end(): void {
    if (this.gone && this.reading === 0) this.ctx.db.close()
  }
}

const keyOf = ({ domain, author, id }: RemoteReference): string => `${domain}/${author}/${id}`

type Rows = Pick<NodeHeadings, 'reads' | 'lists'>

/** The ids that read differently in `after`, and the lists that hold other rows. */
function changeOf(before: Rows, after: Rows): NodeChange {
  const differing = (was: ReadonlyMap<string, string>, is: ReadonlyMap<string, string>): string[] =>
    [...new Set([...was.keys(), ...is.keys()])].filter((id) => was.get(id) !== is.get(id))
  const blocks = differing(before.reads, after.reads)
  return { blocks, lists: [...differing(before.lists, after.lists), ...blocks.filter((id) => remoteRowOf(id) !== null).map(remotePropertiesId)] }
}

export class NodeIndexes {
  /** The open indexes, the one that answered last at the end. */
  private readonly open = new Map<string, Open>()
  /** The last piece of work on each node's index, so that no two run at once. */
  private readonly lines = new Map<string, { reference: RemoteReference; ended: Promise<unknown> }>()
  private closed = false

  constructor(private readonly o: IndexesOptions) {}

  /** Answers `read` from the index that holds `id`, or `none` when there is none to be had now. */
  async answer<T>(id: string, ask: Ask, read: (ctx: Ctx) => T | Promise<T>, none: () => T | Promise<T>): Promise<T> {
    for (;;) {
      const open = await this.find(id, ask)
      if (open === null || this.closed) return none()
      // Another copy may have taken its place since it was found.
      if (!open.gone) return open.answer(read)
    }
  }

  /** Answers `read` from an index open now, for a call that can't wait; null with none. */
  answerNow<T>(id: string, read: (ctx: Ctx) => T): T | null {
    const open = this.holding(id)
    return open !== null && this.stands(open) ? read(open.ctx) : null
  }

  /** The ids `ids` in groups, each of which one open index holds; an id that none holds is alone. */
  together(ids: readonly string[]): string[][] {
    const groups = new Map<Open | string, string[]>()
    for (const id of ids) {
      const held = this.holding(id) ?? id
      groups.set(held, [...(groups.get(held) ?? []), id])
    }
    return [...groups.values()]
  }

  private async find(id: string, ask: Ask): Promise<Open | null> {
    const by = remoteAuthorOf(id)
    if (by === null || this.closed) return null
    const row = remoteRowOf(id)
    const found = this.holding(id) ?? (row === null ? await this.naming(id, by) : await this.opened(row, ask))
    if (found === null) return null
    // What its author or its instance withdrew, or the reader said no to, shows no more, whatever the index was made from.
    const open = this.stands(found) ? found : await this.renew(found.reference)
    return open === null || row === null ? open : this.read(open, row, ask)
  }

  /** Brings up to date what the call asks of `open`, and answers the index that holds it then. */
  private async read(open: Open, row: RemoteReference, { rows, wait }: Ask): Promise<Open | null> {
    const { reference, copy } = open
    if (rows && copy.waiting.has(row.id)) {
      const read = this.o.read(reference, row.id)
      if (wait) await read
      else this.behind(read)
      return wait ? (this.holding(remoteRowId(row)) ?? open) : open
    }
    const due = this.o.due(reference, reference.id) ? reference.id : rows && this.o.due(reference, row.id) ? row.id : null
    if (due !== null) this.behind(this.o.read(reference, due))
    return open
  }

  private behind(work: Promise<unknown>): void {
    work.catch(this.o.failed)
  }

  /** Whether `open` may still answer: its instance has the yes it had, and nothing withdrew the text it shows. */
  private stands({ reference, allowed, copy }: Open): boolean {
    const now = this.o.allowed(reference.domain)
    return now === allowed && (!copy.shown || showsCopy(stateFor(this.o.db(), reference, now)))
  }

  /** The open index holding `id`, its row's own first, which is then the one that answered last. */
  private holding(id: string): Open | null {
    const row = remoteRowOf(id)
    const held = row === null ? (id.split('@', 1)[0] ?? id) : remoteRowId(row)
    const own = row === null ? undefined : this.open.get(keyOf(row))
    const found = own ?? [...this.open.values()].reverse().find(({ copy }) => copy.reads.has(held))
    if (found !== undefined) this.keep(found)
    return found ?? null
  }

  private keep(open: Open): void {
    const key = keyOf(open.reference)
    this.open.delete(key)
    this.open.set(key, open)
    for (const [oldest, one] of this.open) {
      if (this.open.size <= INDEXES_OPEN) return
      this.open.delete(oldest)
      one.letGo()
    }
  }

  /** An index holding `row`, made from a copy kept of it, or read when there is none and the call can wait. */
  private async opened(row: RemoteReference, { wait }: Ask): Promise<Open | null> {
    const id = remoteRowId(row)
    if (this.o.allowed(row.domain)) {
      for (const node of nodesKeeping(this.o.db(), row.author, row.id).slice(0, LOOK_IN)) {
        const open = await this.made({ ...node, domain: row.domain })
        if (open?.copy.reads.has(id) === true) return open
      }
    }
    const open = await this.made(row)
    if (open !== null) return open
    const read = this.o.read(row, row.id)
    if (!wait) {
      this.behind(read)
      return null
    }
    await read
    return this.made(row, true)
  }

  /** An index of one of the author's nodes that names the tag or the property `id`. */
  private async naming(id: string, { domain, author }: RemoteAuthorId): Promise<Open | null> {
    if (!this.o.allowed(domain)) return null
    for (const node of nodesKeeping(this.o.db(), author, null).slice(0, LOOK_IN)) {
      const open = await this.made({ ...node, domain })
      if (open?.copy.reads.has(id) === true) return open
    }
    return null
  }

  /** Runs `work` on a node's index once every piece of work asked for before it has ended. */
  private inTurn<T>(reference: RemoteReference, work: () => Promise<T>): Promise<T> {
    const key = keyOf(reference)
    const next = (this.lines.get(key)?.ended ?? Promise.resolve()).then(work)
    const ended: Promise<unknown> = next
      .catch(() => {
        // why: the caller of this work gets its failure; the line only waits for it to end.
      })
      .then(() => this.lines.get(key)?.ended === ended && this.lines.delete(key))
    this.lines.set(key, { reference, ended })
    return next
  }

  /** The node's index, open already or made from the copy kept of it; null with no copy, or after a read that left none, one that says so. */
  private made(reference: RemoteReference, unanswered = false): Promise<Open | null> {
    return this.inTurn(reference, async () => this.open.get(keyOf(reference)) ?? this.make(reference, null, unanswered))
  }

  /** Makes a node's index again from what is kept now, and tells what reads differently. Null when it can't be, or when the index was let go of meanwhile to make room. */
  private renew(reference: RemoteReference): Promise<Open | null> {
    const key = keyOf(reference)
    const open = this.open.get(key)
    // Withdrawn text leaves the open index at once: no call is answered from it while the next is made.
    const withdrawn = open !== undefined && !this.stands(open) ? open : null
    if (withdrawn !== null) {
      this.open.delete(key)
      withdrawn.letGo()
    }
    return this.inTurn(reference, async () => {
      const before = this.open.get(key) ?? withdrawn
      return before === null ? null : this.make(reference, before, false)
    })
  }

  private async make(reference: RemoteReference, before: Open | null, unanswered: boolean): Promise<Open | null> {
    if (this.closed) return null
    const allowed = this.o.allowed(reference.domain)
    const copy = await keptNode(this.o.db(), reference, { allowed, unanswered, endOf: (id, fingerprint) => this.o.endOf(reference, id, fingerprint) })
    const current = before === null || before.gone ? null : before
    // A node the cache let go of to make room leaves the index as it is.
    if (this.hasClosed()) return null
    if (copy === null || copy.mark === current?.copy.mark) return current
    const built = await this.o.build(copy)
    if (this.hasClosed()) return null
    const open = new Open(
      reference,
      openIndex(built),
      { shown: copy.shown, waiting: copy.waiting, mark: copy.mark, reads: built.reads, lists: built.lists },
      allowed,
    )
    current?.letGo()
    this.keep(open)
    if (before !== null) {
      const change = changeOf(before.copy, built)
      if (change.blocks.length + change.lists.length > 0) this.o.changed(change)
    }
    return open
  }

  /** Whether the service closed, read afresh after a wait. */
  private hasClosed(): boolean {
    return this.closed
  }

  /** Makes the open indexes again that `which` takes, where their copies changed, and those being made now, which may hold the copy from before. */
  async refresh(which: (reference: RemoteReference) => boolean): Promise<void> {
    const references = new Map([...this.lines.values(), ...this.open.values()].map(({ reference }) => [keyOf(reference), reference]))
    await Promise.all([...references.values()].filter(which).map((reference) => this.renew(reference)))
  }

  /** Waits until no index is being made. */
  async idle(): Promise<void> {
    while (this.lines.size > 0) await Promise.all([...this.lines.values()].map(({ ended }) => ended))
  }

  /** Closes every index. No call is answered after. */
  close(): void {
    this.closed = true
    for (const open of this.open.values()) open.letGo()
    this.open.clear()
  }
}

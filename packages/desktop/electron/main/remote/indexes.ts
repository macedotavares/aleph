// The indexes of other people's nodes in memory (`node-index.ts`), and which of
// them answers for an id (docs/plans/network-2-links.md, section 8). A row's id
// says whose it is and not which node it was reached through, so an index that
// holds it answers, the node's own before one it is a row of; with none open,
// one is made from the copy in `remote.db`, read first when there is none. A
// kept copy answers at once and is read again behind when it is due (D15), and
// a row whose list wasn't in the answer has it read as the row opens.
//
// Once a read changed what is kept, the index is made again and `changed` hears
// the ids that differ, which the windows take as any change of the workspace.

import type { Database as Db } from 'better-sqlite3'
import {
  parseRemoteNamedId,
  parseRemoteRowId,
  remotePartOf,
  remotePropertiesId,
  remotePropertiesOf,
  remoteRowId,
  type RemoteReference,
  type SignedBlock,
} from '@aleph/shared'
import { statement } from '../db/statements.js'
import { AppError, type Ctx } from '../services/context.js'
import { nodeIndex, type NodeCopy } from './node-index.js'
import { keptBlocks, nodesKeeping } from './store.js'
import { unshownWords } from './words.js'

/** How many indexes stay in memory, the one asked last kept longest. */
const KEEP = 12
/** The nodes of an author whose indexes are made to look for a property or a tag no open one holds, as a tab kept from the last launch may name. */
const LOOK_IN = 5

export interface IndexesOptions {
  db: () => Db
  /** Whether the copy of the node, or of the rows under one of its blocks, is due a read. */
  due: (reference: RemoteReference, blockId: string) => boolean
  /** Reads block `blockId` of the node and the rows under it into `remote.db`, when the instance may be asked. */
  read: (reference: RemoteReference, blockId: string) => Promise<void>
  /** Whether the node's copy may show: its instance is on the yes list, and nothing its author did takes it away. */
  shows: (reference: RemoteReference) => boolean
  /** What stands at the end of a block's list when the last read of it left rows out: null where it had none to give, undefined with no read. */
  endOf: (reference: RemoteReference, blockId: string) => string | null | undefined
  changed: (ids: NodeChange) => void
}

/** The ids of the rows that differ between two copies of a node, and the lists: theirs, and their nodes' properties. */
export interface NodeChange {
  blocks: string[]
  lists: string[]
}

interface Open {
  reference: RemoteReference
  ctx: Ctx
  /** Each row's fingerprint, its words when it can't be shown, and what its list ends with: what a newer copy is compared by. */
  marks: ReadonlyMap<string, string>
  /** The blocks whose lists wait to be read. */
  waiting: ReadonlySet<string>
}

const keyOf = ({ author, id }: RemoteReference): string => `${author}/${id}`

export class NodeIndexes {
  private readonly open = new Map<string, Open>()

  constructor(private readonly o: IndexesOptions) {}

  /** The open index that answers for `id`, or null: for a call that can't wait, on rows a window shows. */
  held(id: string): Ctx | null {
    return this.holding(id)?.ctx ?? null
  }

  /** The index that answers for `id`. With `list`, the rows under it are asked for, and are read first when they never were. */
  async of(id: string, list: boolean): Promise<Ctx> {
    const row = remotePropertiesOf(id) ?? id
    const open = this.holding(row) ?? (await this.made(row))
    if (open === null) throw AppError.notFound(id)
    const { reference } = open
    const block = parseRemoteRowId(row)?.id
    if (list && block !== undefined && open.waiting.has(block)) {
      await this.o.read(reference, block)
      return this.holding(row)?.ctx ?? open.ctx
    }
    if (this.o.due(reference, reference.id)) void this.o.read(reference, reference.id)
    return open.ctx
  }

  /** The open index holding `id`, the node's own first, which is then the one asked last. */
  private holding(id: string): Open | null {
    const at = parseRemoteRowId(remotePartOf(id))
    const own = at === null ? undefined : this.open.get(keyOf(at))
    const found = own ?? [...this.open.values()].reverse().find(({ ctx }) => statement(ctx.db, 'SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined)
    if (found === undefined) return null
    this.keep(found)
    return found
  }

  private keep(open: Open): void {
    const key = keyOf(open.reference)
    this.open.delete(key)
    this.open.set(key, open)
    for (const [oldest, { ctx }] of this.open) {
      if (this.open.size <= KEEP) return
      this.open.delete(oldest)
      ctx.db.close()
    }
  }

  /** An index holding `id`, made from what is kept, or read when nothing of it is; null when it can't be. */
  private async made(id: string): Promise<Open | null> {
    const at = parseRemoteRowId(remotePartOf(id))
    if (at === null) return this.naming(id)
    const kept = nodesKeeping(this.o.db(), at.author, at.id)
    for (const reference of kept) {
      const open = this.make(reference)
      if (open !== null) return open
    }
    const reference = kept[0] ?? at
    await this.o.read(reference, reference.id)
    return this.holding(id) ?? this.make(reference)
  }

  /** An index of one of the author's nodes that names the tag or the property `id`. */
  private naming(id: string): Open | null {
    const by = parseRemoteNamedId(id)
    if (by === null) return null
    for (const reference of nodesKeeping(this.o.db(), by.author, null).slice(0, LOOK_IN)) {
      if (this.open.has(keyOf(reference))) continue
      this.make(reference)
      const found = this.holding(id)
      if (found !== null) return found
    }
    return null
  }

  /** The node's index made from the copy kept of it, in place of the one open; null with no copy to show. */
  private make(reference: RemoteReference): Open | null {
    const copy = this.copyOf(reference)
    if (copy === null) return null
    this.open.get(keyOf(reference))?.ctx.db.close()
    const open: Open = { reference, ctx: nodeIndex(reference, copy), marks: copy.marks, waiting: copy.waiting }
    this.keep(open)
    return open
  }

  /** The copy kept of the node, and what tells it from another; null when its own block isn't there to show. */
  private copyOf(reference: RemoteReference): (NodeCopy & Pick<Open, 'marks' | 'waiting'>) | null {
    const kept = this.o.shows(reference) ? keptBlocks(this.o.db(), reference) : []
    const blocks = new Map<string, SignedBlock>()
    const unshown = new Map<string, string>()
    for (const block of kept) {
      if (block.signed === null) unshown.set(block.id, unshownWords(block.state))
      else blocks.set(block.id, JSON.parse(block.signed) as SignedBlock)
    }
    if (!blocks.has(reference.id)) return null
    const ends = new Map<string, string>()
    const waiting = new Set<string>()
    for (const [id, { block }] of blocks) {
      const listed = block.children ?? []
      const end = this.o.endOf(reference, id)
      if (end !== null && listed.length > 0 && !listed.some((child) => blocks.has(child) || unshown.has(child))) {
        // Its rows were never read: one row stands for them, so the row opens, and they are read as it does.
        waiting.add(id)
        ends.set(id, end ?? '')
      } else if (end != null) ends.set(id, end)
    }
    const marks = new Map(kept.map((block) => [block.id, `${block.fingerprint ?? block.state} ${ends.get(block.id) ?? '-'}`]))
    return { blocks, unshown, ends, marks, waiting }
  }

  /** Makes the open indexes of the author's nodes again where their copies changed, and tells what did. One that may show no more closes. */
  refresh({ author }: Pick<RemoteReference, 'author'>): void {
    for (const open of [...this.open.values()]) if (open.reference.author === author) this.renew(open)
  }

  private renew({ reference, ctx, marks: before }: Open): void {
    const copy = this.copyOf(reference)
    const after = copy?.marks ?? new Map<string, string>()
    const ids = new Set([...before.keys(), ...after.keys()].filter((id) => before.get(id) !== after.get(id)))
    if (ids.size === 0) return
    ctx.db.close()
    if (copy === null) this.open.delete(keyOf(reference))
    else this.open.set(keyOf(reference), { reference, ctx: nodeIndex(reference, copy), marks: copy.marks, waiting: copy.waiting })
    const blocks = [...ids].map((id) => remoteRowId({ ...reference, id }))
    this.o.changed({ blocks, lists: [...blocks, ...blocks.map(remotePropertiesId)] })
  }

  /** Closes the open indexes of the nodes at `domain`, which the reader said no to, and tells that their rows are gone. */
  letGo(domain: string): void {
    for (const { reference, ctx, marks } of [...this.open.values()]) {
      if (reference.domain !== domain) continue
      this.open.delete(keyOf(reference))
      ctx.db.close()
      const blocks = [...marks.keys()].map((id) => remoteRowId({ ...reference, id }))
      this.o.changed({ blocks, lists: blocks })
    }
  }

  close(): void {
    for (const { ctx } of this.open.values()) ctx.db.close()
    this.open.clear()
  }
}

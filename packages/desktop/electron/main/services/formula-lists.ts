// The lists the formulas' keeper reads (FX2, docs/plans/fx2-formula-rows.md
// 2.4; FX4, docs/plans/fx4-formulas-in-fields.md 2.13), kept beside it
// (`formula-kept.ts`): a node's rows, a search node's results, a tag's
// carriers and a list read from the graph (FX6, `formula-graph-lists.ts`),
// each as columns (`formula-columns.ts`) with the properties read across
// them.
//
// A list is read whole up to 500 rows at a change; past that, the rows a
// change set names are placed alone (`formula-list-places.ts`, and
// `formula-tag-lists.ts` for a tag), and past 2,000 of them it is read whole
// again, on the search thread past 5,000 rows, as is a long column of a
// stored property. A graph list a change set touches is read again whole,
// on the search thread past 5,000 rows. A change set's rows are found in
// each list by their hashes, with no statement; `take` gives the lists whose
// readers are stale, and a read that lands later tells the keeper whose
// readers to work out.

import { CELL_FORMULA } from './formula-cells.js'
import { listLength, readCells, readListColumns, readSearchColumns, type CellRead } from './formula-world.js'
import { KeptList, type ListColumns, type RowHash } from './formula-columns.js'
import type { FieldRead, FieldRequest, StoredReads } from './formula-field-columns.js'
import type { FieldChanges } from './formula-fields.js'
import { placeNamed } from './formula-list-places.js'
import { graphListChange, readGraphColumns, readGraphUpTo, type GraphRead } from './formula-graph-lists.js'
import { lineageOf, listKindOf, placeTagged, readTagColumns, tagListChange, type TagRead } from './formula-tag-lists.js'
import type { WriteHold } from './write-hold.js'
import type { Ctx } from './context.js'

/** The list lengths the keeper's paths turn at. */
export interface Limits {
  whole: number
  moved: number
  thread: number
}

/** A list read whole off the main process: its columns, null for a node gone; null whole when the thread can't. */
export type WholeRows = (parentId: string, mark: '.' | ',') => Promise<{ columns: ListColumns | null } | null>

/** A tag's carriers read whole off the main process (FX4 2.13); null when the thread can't. */
export type TagRows = (tagId: string, mark: '.' | ',') => Promise<TagRead | null>

/** A list read from the graph whole off the main process (FX6, D18), by its source's key; null when the thread can't. */
export type GraphRows = (key: string, mark: '.' | ',') => Promise<GraphRead | null>

/** A stored property read for a list's rows off the main process (FX4 2.13); null when the thread can't. */
export type FieldRows = (req: FieldRequest) => Promise<FieldRead | null>

/** A search node's results as the kept searches list them; null for a node with no query. */
export type SearchRows = (ctx: Ctx, nodeId: string) => Promise<readonly string[] | null>

/** Where the lists are read: the search thread's reads, the kept searches, the lengths, the hash. */
export interface ListSources {
  readonly wholeRows: WholeRows | null
  readonly tagRows: TagRows | null
  readonly graphRows: GraphRows | null
  readonly fieldRows: FieldRows | null
  readonly searchRows: SearchRows | null
  readonly limits: Limits
  readonly hash: RowHash
}

/** What the lists ask of the keeper. */
export interface ListsHost {
  /** Counts the keeper's opens: a read that lands after another is let go. */
  generation(): number
  mark(): '.' | ','
  zone(): string | null
  readonly gate: WriteHold
  track(p: Promise<void>): void
  /** A read of `node`'s list or of a column across it landed: its readers worked out. */
  landed(ctx: Ctx, node: string): void
}

/** What a change set names that the lists hear, with what the keeper found of it. */
export interface ListChanges {
  readonly changes: FieldChanges & { readonly results: readonly string[] }
  /** The blocks and places it names. */
  readonly named: readonly string[]
  /** The lists to read again: a list's node trashed or restored, a list whose rows changed. */
  readonly again: ReadonlySet<string>
  /** The blocks whose cells a kept list may hold. */
  readonly cells: readonly string[]
}

/** Whether a list's row `i`, found by a block's hash, is that block's: by its rowid, or its placement's. */
function isRow(list: KeptList, i: number, got: CellRead): boolean {
  const rowid = list.rowids[i] ?? 0
  return list.byBlock ? rowid === got.rowid : got.places.includes(rowid)
}

/** The rows of a list's property columns whose nodes, or value blocks, the ids name, stale; whether any were. */
function staleRows(list: KeptList, ids: Iterable<string>, hash: RowHash): boolean {
  let any = false
  for (const id of ids) {
    const h = hash(id)
    const rows = list.rowsHashed(h)
    for (const column of list.columns.values()) rows.push(...column.rowsHashed(h))
    for (const i of rows) list.staleRow(i)
    any ||= rows.length > 0
  }
  return any
}

/** The keeper's lists, by their nodes. */
export class KeptLists {
  readonly all = new Map<string, KeptList>()
  /** The lists kept whoever reads them: those the phone's snapshot read last (FX4 step 11, `formula-snapshot-reads.ts`). */
  held: ReadonlySet<string> = new Set()

  constructor(
    private readonly host: ListsHost,
    private readonly from: ListSources,
  ) {}

  /** Nothing kept, nothing held: the keeper's reset. */
  clear(): void {
    this.all.clear()
    this.held = new Set()
  }

  /** The list of `node`'s rows, kept, read now when no formula read it yet. */
  listFor(ctx: Ctx, node: string): KeptList {
    let list = this.all.get(node)
    if (list !== undefined) return list
    list = new KeptList(node)
    this.all.set(node, list)
    const kind = listKindOf(ctx.db, node)
    if (kind.kind === 'gone') list.state = 'gone'
    else if (kind.kind === 'search') {
      list.search = true
      this.readSearch(ctx, list)
    } else if (kind.kind === 'tag') this.readTag(ctx, list, kind.carriers)
    else if (kind.kind === 'graph') {
      list.graph = true
      this.readGraph(ctx, list)
    } else this.readWhole(ctx, list)
    return list
  }

  /** Whether a row of any kept list may be `id`'s: its hash found, with no statement. */
  heldAnywhere(id: string): boolean {
    const hash = this.from.hash(id)
    for (const list of this.all.values()) if (list.state === 'ready' && list.rowsHashed(hash).length > 0) return true
    return false
  }

  /**
   * The rows of a kept list that are `id`'s and no formula's, in order (FX6,
   * D9, D14): where a sentence's row or a cell's node stands in a list that
   * leaves THIS out. A formula's own rows are left out of what it reads
   * already (`formula-column-view.ts`). Found by its hash, with no statement
   * when no row may be it; each then confirmed by its identity, in one.
   */
  rowsBeing(ctx: Ctx, list: KeptList, id: string): readonly number[] {
    if (list.state !== 'ready') return []
    const found = list.rowsHashed(this.from.hash(id)).filter((i) => list.kinds[i] !== CELL_FORMULA || list.formulaAt.get(i) !== id)
    if (found.length === 0) return found
    const got = readCells(ctx.db, [id], this.host.mark(), true).get(id)
    return got === undefined || got === null ? [] : found.filter((i) => isRow(list, i, got)).sort((a, b) => a - b)
  }

  /**
   * The lists whose rows a change set changed, read or placed again, their
   * columns' rows named stale: the lists whose readers are stale. A list whose
   * change waits on a read that is out is left out: its readers keep their
   * values until the read lands, and are worked out then (`readLate`, #1712).
   */
  take(ctx: Ctx, { changes, named, again, cells }: ListChanges): Set<string> {
    const stale = new Set<string>()
    const blocks = new Set(changes.blocks)
    for (const node of again) if (this.listAgain(ctx, node, { named, trashed: blocks.has(node) })) stale.add(node)
    this.tagsAgain(ctx, changes, stale)
    this.graphAgain(ctx, changes, stale)
    this.cellsAgain(ctx, cells, stale)
    this.rowsAgain(changes, stale)
    for (const node of changes.results) {
      const list = this.all.get(node)
      if (list?.search === true) this.readSearch(ctx, list)
    }
    return stale
  }

  /** How a stored column is read, and where a long one lands. */
  storedReads(ctx: Ctx, setByOf: StoredReads['setByOf']): StoredReads {
    return {
      setByOf,
      mark: this.host.mark(),
      zone: this.host.zone(),
      hash: this.from.hash,
      thread: this.from.limits.thread,
      fieldRows: this.from.fieldRows,
      late: (list, read, land) => {
        this.columnLate(ctx, list, read, land)
      },
    }
  }

  /** A list whose rows a change set changed: read again whole, or its named rows placed; whether its readers are stale. */
  private listAgain(ctx: Ctx, node: string, change: { named: readonly string[]; trashed: boolean }): boolean {
    const list = this.all.get(node)
    if (list === undefined || list.byBlock) return false
    if (list.out) {
      list.touched = true
      return false
    }
    const { whole: wholeUpTo, moved } = this.from.limits
    if (change.trashed || list.state !== 'ready' || list.length <= wholeUpTo || change.named.length > moved) return !this.readWhole(ctx, list)
    placeNamed(ctx.db, list, change.named, this.host.mark(), this.from.hash)
    return true
  }

  /** The tags' lists a change set reaches (2.13): the nodes it names placed alone, or read whole. */
  private tagsAgain(ctx: Ctx, changes: FieldChanges, stale: Set<string>): void {
    for (const list of this.all.values()) {
      const change = tagListChange(list, changes)
      if (change === 'none') continue
      if (list.out) list.touched = true
      else if (change === 'whole' || list.state !== 'ready' || change.length > this.from.limits.moved) {
        if (!this.readTag(ctx, list)) stale.add(list.node)
      } else {
        placeTagged(ctx.db, list, change, this.host.mark(), this.from.hash)
        stale.add(list.node)
      }
    }
  }

  /** The graph lists a change set touches (FX6, D19), read again whole. */
  private graphAgain(ctx: Ctx, changes: FieldChanges, stale: Set<string>): void {
    for (const list of this.all.values()) {
      if (!graphListChange(list, changes, this.from.hash)) continue
      if (list.out) list.touched = true
      else if (!this.readGraph(ctx, list)) stale.add(list.node)
    }
  }

  /** The cells of rows a formula reads, read again in place; a graph list whose row went to the Trash, read again whole (FX6). */
  private cellsAgain(ctx: Ctx, named: readonly string[], stale: Set<string>): void {
    if (named.length === 0) return
    const read = readCells(ctx.db, named, this.host.mark(), true)
    for (const list of this.all.values()) {
      if (list.state !== 'ready') continue
      const held = this.setCells(list, named, read)
      if (held === 'none') continue
      if (list.out) list.touched = true
      else if (list.graph && held === 'gone') this.readGraph(ctx, list)
      stale.add(list.node)
    }
  }

  /** The rows of the lists' property columns a change set names, stale, with no statement: by their nodes, or their value blocks (2.13). */
  private rowsAgain(changes: FieldChanges, stale: Set<string>): void {
    const named = new Set([...(changes.fields ?? []), ...(changes.tags ?? []), ...changes.blocks])
    for (const node of changes.lists) if (node !== null) named.add(node)
    for (const list of this.all.values()) {
      if (list.columns.size > 0 && list.state === 'ready' && staleRows(list, named, this.from.hash)) stale.add(list.node)
    }
  }

  /** Each named row's cell set where the list holds it, each row its hash finds confirmed by its identity; whether it holds any, and `gone` when one is in the Trash. */
  private setCells(list: KeptList, ids: readonly string[], read: ReadonlyMap<string, CellRead | null>): 'none' | 'set' | 'gone' {
    let held = false
    let gone = false
    for (const id of ids) {
      const got = read.get(id)
      if (got === undefined || got === null) continue
      for (const i of list.rowsHashed(this.from.hash(id))) {
        if (!isRow(list, i, got)) continue
        list.setCell(i, id, got.cell)
        held = true
        gone ||= got.cell === null
      }
    }
    if (!held) return 'none'
    return gone ? 'gone' : 'set'
  }

  /** A list read whole: here, or on the search thread when it is long and there is one; its readers worked out when it lands. */
  private readWhole(ctx: Ctx, list: KeptList): boolean {
    const db = ctx.db
    const mark = this.host.mark()
    const { wholeRows, hash } = this.from
    if (wholeRows === null || listLength(db, list.node) <= this.from.limits.thread) {
      list.set(readListColumns(db, list.node, mark, hash))
      return false
    }
    this.readLate(ctx, list, async () => {
      const read = await wholeRows(list.node, mark)
      return read === null ? readListColumns(db, list.node, mark, hash) : read.columns
    })
    return true
  }

  /** A tag's carriers read whole (2.13): here, or on the search thread past 5,000 of them; their lineage kept with them. */
  private readTag(ctx: Ctx, list: KeptList, carriers = list.length): boolean {
    const db = ctx.db
    const mark = this.host.mark()
    const { tagRows, hash } = this.from
    list.tag ??= { names: new Set(), blocks: new Set([list.node]) }
    const land = (read: TagRead): ListColumns | null => {
      list.tag = lineageOf(read)
      return read.columns
    }
    if (tagRows === null || carriers <= this.from.limits.thread) {
      list.set(land(readTagColumns(db, list.node, mark, hash)))
      return false
    }
    this.readLate(ctx, list, async () => land((await tagRows(list.node, mark)) ?? readTagColumns(db, list.node, mark, hash)))
    return true
  }

  /**
   * A graph list read whole (FX6, D18): here while it holds 5,000 nodes or
   * fewer, which counts of what names its node say before a row is read, and
   * on the search thread past that, when there is one.
   */
  private readGraph(ctx: Ctx, list: KeptList): boolean {
    const db = ctx.db
    const mark = this.host.mark()
    const { graphRows, hash } = this.from
    const upTo = this.from.limits.thread
    const land = (read: GraphRead): ListColumns | null => {
      list.waits = read.waits ?? []
      return read.columns
    }
    if (graphRows === null) {
      list.set(land(readGraphColumns(db, list.node, mark, hash)))
      return false
    }
    const here = list.length > upTo ? null : readGraphUpTo(db, list.node, mark, hash, upTo)
    if (here !== null) {
      list.set(land(here))
      return false
    }
    this.readLate(ctx, list, async () => land((await graphRows(list.node, mark)) ?? readGraphColumns(db, list.node, mark, hash)))
    return true
  }

  /** A list read again whole, by its kind; whether the read is out. */
  private readAgain(ctx: Ctx, list: KeptList): boolean {
    if (list.search) return this.readSearch(ctx, list)
    if (list.tag !== null) return this.readTag(ctx, list)
    return list.graph ? this.readGraph(ctx, list) : this.readWhole(ctx, list)
  }

  /** A search node's results read, with each row's cell. */
  private readSearch(ctx: Ctx, list: KeptList): boolean {
    const rows = this.from.searchRows
    this.readLate(
      ctx,
      list,
      async () => {
        const ids = rows === null ? null : await rows(ctx, list.node)
        if (ids === null || !ctx.db.open) return null
        return readSearchColumns(ctx.db, ids, this.host.mark(), this.from.hash)
      },
      false,
    )
    return true
  }

  /**
   * A read that lands later: the list's readers worked out then, and the
   * windows told; read again when a change set named it meanwhile. A read
   * on the search thread waits for a large write of your own to end first.
   */
  private readLate(ctx: Ctx, list: KeptList, read: () => Promise<ListColumns | null>, held = true): void {
    const generation = this.host.generation()
    list.out = true
    list.touched = false
    const landed = (async () => {
      let columns: ListColumns | null = null
      try {
        while (held && this.host.gate.waiting !== null) await this.host.gate.waiting
        columns = await read()
      } catch (err) {
        console.error(`[formulas] the rows of ${list.node} could not be read; its formulas read none:`, err)
      }
      if (generation !== this.host.generation() || this.all.get(list.node) !== list || !ctx.db.open) return
      list.out = false
      if (list.takeTouched()) {
        if (this.readAgain(ctx, list)) return
      } else list.set(columns)
      this.host.landed(ctx, list.node)
    })()
    this.host.track(landed)
  }

  /** A stored column's read out on the thread, landed when it comes back to a keeper still open: the list's readers worked out then. */
  private columnLate(ctx: Ctx, list: KeptList, read: () => Promise<FieldRead>, land: (read: FieldRead | null) => void): void {
    const generation = this.host.generation()
    const landed = (async () => {
      while (this.host.gate.waiting !== null) await this.host.gate.waiting
      const got = await read().catch((err: unknown) => {
        console.error(`[formulas] a property across the rows of ${list.node} could not be read:`, err)
        return null
      })
      if (generation !== this.host.generation() || this.all.get(list.node) !== list || !ctx.db.open) return
      land(got)
      this.host.landed(ctx, list.node)
    })()
    this.host.track(landed)
  }
}

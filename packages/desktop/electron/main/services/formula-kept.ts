// Every formula's value, kept in the main process as the change sets come
// (FX2, docs/plans/fx2-formula-rows.md 2.3 and 2.4).
//
// A formula reads what its evaluation reads: `IF`'s branch taken, the rows of
// the lists it read. No trigger can know that without evaluating, so the
// keeper holds it, built at each open from the formulas the index's kind
// finds (`readFormulas`). For each formula it holds its parse, its value (or
// pending), and what it read: the nodes whose value it read (its links, and
// the targets of the one-link rows it read through), the lists whose rows it
// read (a node's rows, `CHILDREN`, the list `ABOVE` reads in, a search node's
// results), and whether it read the clock. Reverse maps say who reads a node's
// value, who reads a list, who reads the clock.
//
// Each list read is kept as columns holding no id strings (`formula-columns.ts`):
// a row's identity, its own value as a kind in a byte and a number in a
// double, and a 32-bit hash of its block's id with the rows sorted by it. A
// binary search on the hash says at once whether a write names a row any
// formula reads, with no statement; the read of that row's cell confirms it
// by its identity, so two ids sharing a hash never mix their rows.
//
// `take` runs in the session's drain, after the kept searches: the formulas a
// change set changed or made, the rows it names read again in place, the
// lists it names read again (whole up to 500 rows; past that the rows it
// names placed by a binary search, and past 2,000 of them read whole, on the
// search thread past 5,000 rows), the readers of all of that marked stale,
// the stale set closed over the reverse maps, and each stale formula
// evaluated once. A formula met again while it is being evaluated is a
// cycle: each formula on the way shows `#REF!`, and so does every formula
// reading one. `take` gives the formulas whose values changed, which the
// change set names.
//
// The first build after an open runs as tasks, yielding every 8 ms; each
// formula is pending until its value lands, and the windows hear the global
// `formulas` at its end. `formula-kept.test.ts` holds every kept value to a
// keeper built from scratch after each write of a walk.

import {
  FILE_FORMULA_OPTIONS,
  FORMULA_ERRORS,
  cellKeyParts,
  evaluateFormula,
  formulaOptionsOfNumbers,
  formulaRowShown,
  parseFormula,
  dayString,
  hostTimeZone,
  wallTime,
  type ChangeSet,
  type FormulaFitNode,
  type FormulaOptions,
  type FormulaPreview,
  type FormulaValue,
  type KeptFormula,
  type ParsedFormula,
  type SnapshotFormula,
} from '@aleph/shared'
import { numbersFromIndex, settingsFromIndex } from '../workspace-settings.js'
import { CELL_FORMULA, CELL_LINK, cellKind, type Cell } from './formula-cells.js'
import { KeptList, rowHash, type ListColumns, type PlacedRow, type RowHash } from './formula-columns.js'
import {
  listLength,
  nodeKind,
  placeOfRowid,
  readCells,
  readFormulas,
  readFormulasAmong,
  readListColumns,
  readNamedRows,
  readNodes,
  readPlacementsByRowid,
  readRowBlock,
  readSearchColumns,
  type CellRead,
  type FormulaRead,
} from './formula-world.js'
import { CYCLE, EMPTY, Evaluating, Previewing, type KeeperReads, type Transient } from './formula-evaluating.js'
import { KeptFields, type FieldChanges, type FieldWorld, type KeptF, type Reads } from './formula-fields.js'
import { WriteHold } from './write-hold.js'
import type { Ctx } from './context.js'

/** A list read whole up to this length at a change: past it, the rows a change set names are placed alone. */
const WHOLE_LIST = 500
/** The rows a change set places in a long list at most: past them, the list is read whole. */
const MOVED_ROWS = 2_000
/** A whole read past this length goes to the search thread, where there is one. */
const THREAD_LIST = 5_000
/** The first build yields to the event loop between formulas once a slice has run this long, ms. */
const SLICE_MS = 8

/** What a change set names that the keeper reads; `formulaRows` and `formulaDefs` the drain's own (FX4 2.12: the properties). */
export type FormulaChanges = Pick<ChangeSet, 'results' | 'all'> & FieldChanges & { formulaRows?: readonly string[] }

/** A list read whole off the main process: its columns, null for a node gone; null whole when the thread can't. */
export type WholeRows = (parentId: string, mark: '.' | ',') => Promise<{ columns: ListColumns | null } | null>

/** A search node's results as the kept searches list them; null for a node with no query. */
export type SearchRows = (ctx: Ctx, nodeId: string) => Promise<readonly string[] | null>

/** Formulas whose values changed outside a change set (a read that landed, the first build's end), or all of them. */
export type ValuesHeard = (ids: readonly string[] | 'all') => void

/** The list lengths the keeper's paths turn at. */
interface Limits {
  whole: number
  moved: number
  thread: number
}

/** One pass's work: the formulas and cells marked stale, each with its value before. */
class Pass {
  readonly stale = new Set<string>()
  readonly before = new Map<string, FormulaValue | null>()

  constructor(private readonly entry: (id: string) => KeptF | undefined) {}

  /** `id` marked stale, when it is a formula or a cell; whether it was new to the pass. */
  mark(id: string): boolean {
    const f = this.entry(id)
    if (f === undefined || this.stale.has(id)) return false
    this.stale.add(id)
    this.before.set(id, f.value)
    return true
  }
}

/** Today in `zone`, `2026-12-09`. */
function todayIn(now: Date, zone: string | null): string {
  return dayString(wallTime(now.getTime(), zone ?? hostTimeZone()))
}

/** Whether two results are the same, pending included. */
function sameValue(a: FormulaValue | null, b: FormulaValue | null): boolean {
  if (a === null || b === null) return a === b
  return JSON.stringify(a) === JSON.stringify(b)
}

/** A node as the formula picker reads it (FX3 2.3): what the fit rule reads, and its value as a link yields it. */
export interface NodeFit {
  readonly fit: FormulaFitNode
  readonly value: KeptFormula
}

/** The open workspace's formulas, their values kept current. */
export class FormulaKeeper implements KeeperReads {
  private readonly formulas = new Map<string, KeptF>()
  private readonly lists = new Map<string, KeptList>()
  private readonly byValue = new Map<string, Set<string>>()
  private readonly byList = new Map<string, Set<string>>()
  private readonly byClock = new Set<string>()
  /** The properties read, and the cells of the properties set by a formula (FX4). */
  private readonly fields = new KeptFields()
  /** A formula by its id, or a cell by its key. */
  private readonly entry = (id: string): KeptF | undefined => this.formulas.get(id) ?? this.fields.cell(id)
  /** The cells of the nodes read by link, by id; null for one gone. */
  private readonly direct = new Map<string, Cell | null>()
  /** The formulas being evaluated, innermost last, and those found in a cycle among them. */
  private readonly stack: string[] = []
  private readonly inCycle = new Set<string>()
  private options: FormulaOptions = FILE_FORMULA_OPTIONS
  private todayIs = ''
  private zone: string | null = null
  private opened = false
  private generation = 0
  /** The first build's tasks, and the reads out on the thread, settled together. */
  private readonly out = new Set<Promise<void>>()
  private readonly gate = new WriteHold()
  private readonly wholeRows: WholeRows | null
  private readonly searchRows: SearchRows | null
  private readonly heard: ValuesHeard
  private readonly limits: Limits
  private readonly hash: RowHash

  /**
   * `wholeRows`: where a long list is read whole, the search thread; without
   * it, here. `searchRows`: a search node's results. `heard`: the formulas
   * whose values changed outside a change set. `limits`: the lengths a test
   * lowers, so its lists take the long path. `hash`: how a row's id is
   * hashed, `rowHash`; a test gives a weaker one, so ids share hashes.
   * `wholeRows` hashes by the same (the search thread by `rowHash`).
   */
  constructor({
    wholeRows = null,
    searchRows = null,
    heard = () => {},
    limits = {},
    hash = rowHash,
  }: { wholeRows?: WholeRows | null; searchRows?: SearchRows | null; heard?: ValuesHeard; limits?: Partial<Limits>; hash?: RowHash } = {}) {
    this.wholeRows = wholeRows
    this.searchRows = searchRows
    this.heard = heard
    this.limits = { whole: WHOLE_LIST, moved: MOVED_ROWS, thread: THREAD_LIST, ...limits }
    this.hash = hash
  }

  /** No read starts on the search thread until a large write of your own ends (`WriteHold`). */
  hold(): void {
    this.gate.hold()
  }

  unhold(): void {
    this.gate.unhold()
  }

  /**
   * At an open: every formula found and pending, the workspace's marks and
   * today read, and the first build started as tasks. `now` is the clock a
   * test sets.
   */
  open(ctx: Ctx, now: Date = new Date()): void {
    this.reset()
    const db = ctx.db
    const settings = settingsFromIndex(db)
    this.options = formulaOptionsOfNumbers(settings.numbers)
    this.zone = settings.timeZone
    this.todayIs = todayIn(now, this.zone)
    this.fields.open(db)
    for (const [id, content, placed] of readFormulas(db)) this.register(id, content, placed)
    this.opened = true
    if (this.formulas.size > 0) this.build(ctx)
  }

  /** Every value worked out again: the index built again, a take landed, the numbers changed. Opened again in a task, on the context `ctx` gives then. */
  rebuild(ctx: () => Ctx | null): void {
    this.reset()
    const generation = this.generation
    const opening = new Promise<void>((resolve) => {
      setImmediate(() => {
        try {
          const now = ctx()
          if (generation === this.generation && now?.db.open === true) {
            this.open(now)
            if (this.formulas.size === 0) this.heard('all')
          }
        } finally {
          resolve()
        }
      })
    })
    this.track(opening)
  }

  /** Nothing kept: the session closed, or a rebuild begins. */
  clear(): void {
    this.reset()
  }

  /** Whether the numbers the index records differ from those the values were worked out by: then they are worked out again. */
  numbersChanged(ctx: Ctx): boolean {
    if (!this.opened) return false
    const next = formulaOptionsOfNumbers(numbersFromIndex(ctx.db))
    if (next.decimalMark === this.options.decimalMark && next.separator === this.options.separator) return false
    this.open(ctx)
    return true
  }

  /** Every read and task out, settled: for tests and the perf run. */
  async settled(): Promise<void> {
    while (this.out.size > 0) await Promise.all([...this.out])
  }

  /** What the keeper holds, counted: for tests and the perf run, which hold a preview to keeping nothing. */
  sizes(): { formulas: number; lists: number; cells: number; byValue: number; byList: number; fieldCells: number } {
    const fieldCells = this.fields.count()
    return { formulas: this.formulas.size, lists: this.lists.size, cells: this.direct.size, byValue: this.byValue.size, byList: this.byList.size, fieldCells }
  }

  /** What a change set changed: the formulas whose values it changed. */
  take(ctx: Ctx, changes: FormulaChanges): string[] {
    if (changes.all === true) {
      this.rebuild(() => ctx)
      return []
    }
    if (!this.opened) return []
    const rows = changes.formulaRows ?? []
    if (this.formulas.size === 0 && rows.length === 0 && this.fields.idle() && (changes.formulaDefs ?? []).length === 0) return []
    const pass = new Pass(this.entry)
    const now = rows.length > 0 ? this.takeFormulaRows(ctx, rows, pass) : new Map<string, FormulaRead>()
    const named = [...new Set([...changes.blocks, ...changes.places])]
    const { cells, again } = this.takeNamed(changes, named, pass)
    this.fields.take(ctx.db, changes, rows, now, (id) => pass.mark(id))
    const blocks = new Set(changes.blocks)
    for (const node of again) this.listAgain(ctx, node, { named, trashed: blocks.has(node) }, pass)
    this.cellsAgain(ctx, cells, pass)
    for (const node of changes.results) {
      const list = this.lists.get(node)
      if (list?.search === true) this.readSearch(ctx, list)
    }
    return this.settle(ctx, pass)
  }

  /**
   * The blocks a change set names: their kept cells let go, their readers
   * stale, a formula placed elsewhere stale (ABOVE reads beside its place);
   * the rows a formula reads to read again, and the lists to read again (a
   * list's node trashed or restored, a list whose rows changed).
   */
  private takeNamed(changes: FormulaChanges, named: readonly string[], pass: Pass): { cells: string[]; again: Set<string> } {
    const blocks = new Set(changes.blocks)
    const places = new Set(changes.places)
    const cells: string[] = []
    const again = new Set<string>()
    for (const id of named) {
      this.direct.delete(id)
      this.readersStale(id, pass)
      if (places.has(id)) this.placedAgain(id, pass)
      if (this.heldAnywhere(id)) cells.push(id)
      if (blocks.has(id) && this.lists.has(id)) again.add(id)
    }
    for (const node of changes.lists) if (node !== null && this.lists.has(node)) again.add(node)
    return { cells, again }
  }

  /** A formula placed elsewhere, stale (ABOVE reads beside its place), its THIS read again (FX4 2.8): a value's holders changed with it. */
  private placedAgain(id: string, pass: Pass): void {
    const f = this.formulas.get(id)
    if (f !== undefined) {
      delete f.placed
      delete f.self
    }
    pass.mark(id)
  }

  /** The formulas made, changed, turned back, trashed or restored, read again; their readers stale. What the read found. */
  private takeFormulaRows(ctx: Ctx, rows: readonly string[], pass: Pass): Map<string, FormulaRead> {
    const now = readFormulasAmong(ctx.db, rows)
    for (const id of rows) {
      const read = now.get(id)
      const f = this.formulas.get(id)
      this.direct.delete(id)
      this.readersStale(id, pass)
      if (read === undefined) {
        if (f !== undefined) this.unregister(f)
      } else if (f === undefined) {
        this.register(id, read.content, read.placed)
        pass.mark(id)
      } else {
        if (f.content !== read.content) {
          f.content = read.content
          f.parsed = parseFormula(read.content, FILE_FORMULA_OPTIONS)
        }
        // Made a formula again, or written: its THIS read again too.
        this.placedAgain(id, pass)
        f.placed = read.placed
      }
    }
    return now
  }

  /** Who reads `id`'s value, and every list holding it as a formula row, stale. */
  private readersStale(id: string, pass: Pass): void {
    for (const r of this.byValue.get(id) ?? []) pass.mark(r)
    for (const list of this.lists.values()) if (list.formulaRows.has(id)) this.listStale(list.node, pass)
  }

  private listStale(node: string, pass: Pass): void {
    for (const r of this.byList.get(node) ?? []) pass.mark(r)
  }

  /** A list whose rows a change set changed: read again whole, or its named rows placed; its readers stale. */
  private listAgain(ctx: Ctx, node: string, change: { named: readonly string[]; trashed: boolean }, pass: Pass): void {
    const list = this.lists.get(node)
    if (list === undefined || list.search) return
    if (list.out) {
      list.touched = true
      return
    }
    const whole = change.trashed || list.state !== 'ready' || list.length <= this.limits.whole || change.named.length > this.limits.moved
    if (whole) this.readWhole(ctx, list)
    else this.place(ctx, list, change.named)
    this.listStale(node, pass)
  }

  /** The cells of rows a formula reads, read again in place; their lists' readers stale. */
  private cellsAgain(ctx: Ctx, named: readonly string[], pass: Pass): void {
    if (named.length === 0) return
    const read = readCells(ctx.db, named, this.options.decimalMark, true)
    for (const list of this.lists.values()) {
      if (list.state !== 'ready' || !this.setCells(list, named, read)) continue
      if (list.out) list.touched = true
      this.listStale(list.node, pass)
    }
  }

  /** Whether a row of any kept list may be `id`'s: its hash found, with no statement. */
  private heldAnywhere(id: string): boolean {
    const hash = this.hash(id)
    for (const list of this.lists.values()) if (list.state === 'ready' && list.rowsHashed(hash).length > 0) return true
    return false
  }

  /** Each named row's cell set where the list holds it, each row its hash finds confirmed by its identity; whether it holds any. */
  private setCells(list: KeptList, ids: readonly string[], read: ReadonlyMap<string, CellRead | null>): boolean {
    let held = false
    for (const id of ids) {
      const got = read.get(id)
      if (got === undefined || got === null) continue
      for (const i of list.rowsHashed(this.hash(id))) {
        const rowid = list.rowids[i] ?? 0
        if (list.search ? rowid !== got.rowid : !got.places.includes(rowid)) continue
        list.setCell(i, id, got.cell)
        held = true
      }
    }
    return held
  }

  /** Local midnight: every formula that reads the clock worked out again; the formulas whose values changed. */
  midnight(ctx: Ctx, now: Date = new Date()): string[] {
    if (!this.opened) return []
    this.todayIs = todayIn(now, this.zone)
    const pass = new Pass(this.entry)
    for (const id of this.byClock) pass.mark(id)
    return this.settle(ctx, pass)
  }

  /** A formula row's fact, as a row a list read brings carries it; undefined for a block that is no formula. */
  fact(id: string): KeptFormula | undefined {
    const f = this.entry(id)
    if (f === undefined) return undefined
    return f.value === null ? { pending: true } : { value: f.value }
  }

  /** Each id's value as a link to it yields it: a formula's kept result, or pending; any other node's own value. */
  valuesOf(ctx: Ctx, ids: readonly string[]): Record<string, KeptFormula> {
    const out: Record<string, KeptFormula> = {}
    for (const id of ids) {
      const fact = this.fact(id)
      if (fact !== undefined || !this.opened) {
        out[id] = fact ?? { pending: true }
        continue
      }
      const parts = cellKeyParts(id)
      // A key reads the node's property, as `[@…]` would (FX4 2.14): a cell is kept from then on.
      const world = new Evaluating(this, ctx, parts?.holder ?? id, this.todayIs)
      const value = parts === null ? world.value(id) : world.field(parts.holder, parts.def)
      out[id] = world.pending ? { pending: true } : { value }
      // A cell no formula reads isn't kept.
      for (const read of world.values) if (!this.byValue.has(read)) this.direct.delete(read)
    }
    return out
  }

  /**
   * Each node as the formula picker reads it (FX3 2.3): its cell, its kind
   * and its count of rows in one statement, and the targets of the rows that
   * are one link in one more; each one's value, the cells held for the call
   * alone. Null for a node gone. `values: false` reads no target and works
   * out no value.
   */
  cellsOf(ctx: Ctx, ids: readonly string[], { values = true }: { values?: boolean } = {}): Map<string, NodeFit | null> {
    const mark = this.options.decimalMark
    const read = readNodes(ctx.db, ids, mark)
    let worked: Record<string, KeptFormula> = {}
    if (values) {
      const added: string[] = []
      const hold = (id: string, cell: Cell | null) => {
        if (this.formulas.has(id) || this.direct.has(id)) return
        this.direct.set(id, cell)
        added.push(id)
      }
      for (const [id, node] of read) hold(id, node?.cell ?? null)
      const targets = new Set([...read.values()].flatMap((node) => (node?.cell.kind === CELL_LINK ? [node.cell.target] : [])))
      for (const [id, got] of readCells(
        ctx.db,
        [...targets].filter((t) => !this.formulas.has(t) && !this.direct.has(t)),
        mark,
      ))
        hold(id, got?.cell ?? null)
      worked = this.valuesOf(ctx, ids)
      for (const id of added) if (!this.byValue.has(id)) this.direct.delete(id)
    }
    const out = new Map<string, NodeFit | null>()
    for (const id of ids) {
      const node = read.get(id) ?? null
      out.set(
        id,
        node === null ? null : { fit: { cell: cellKind(node.cell), rows: node.rows, search: node.kind === 'search' }, value: worked[id] ?? { pending: true } },
      )
    }
    return out
  }

  /**
   * Every formula that reads `id`'s value, directly or through others (FX3
   * 2.4): by a link, or through a list it reads holding a formula that
   * reads it. A list read up to the reader's place (ABOVE) holds only the
   * formulas above the reader. The reverse maps walked, in memory: nothing
   * is evaluated or changed.
   */
  dependentsOf(id: string): Set<string> {
    const out = new Set<string>()
    // An array's iterator walks what is pushed onto it as it goes.
    const queue = [id]
    for (const read of queue) {
      for (const r of this.readersOf(read)) {
        if (out.has(r)) continue
        out.add(r)
        queue.push(r)
      }
    }
    return out
  }

  /** The formulas that read `id`'s value: by a link, or through a list holding it as a row they read. */
  private readersOf(id: string): string[] {
    const readers = [...(this.byValue.get(id) ?? [])]
    for (const list of this.lists.values()) {
      if (list.formulaRows.has(id)) for (const r of this.byList.get(list.node) ?? []) if (this.readsRow(r, list, id)) readers.push(r)
    }
    return readers
  }

  /** Whether `reader`, reading `list`, reads its formula row `row`: whole, or `row` above the reader's first row in it. */
  private readsRow(reader: string, list: KeptList, row: string): boolean {
    const reads = this.formulas.get(reader)?.reads
    if (reads === null || reads === undefined || reads.whole.has(list.node)) return true
    let rowAt = Infinity
    let readerAt = Infinity
    for (const [i, id] of list.formulaAt) {
      if (id === row) rowAt = Math.min(rowAt, i)
      if (id === reader) readerAt = Math.min(readerAt, i)
    }
    return rowAt < readerAt
  }

  /**
   * `body` worked out as if it were `self`'s formula, keeping nothing (FX3
   * 2.4): no list, no cell, no reader. A list it doesn't keep is read when
   * it has 5,000 rows or fewer, a kept one summed up to 100,000; past them,
   * too long. A search node's results it doesn't keep are asked of the kept
   * searches, then the body worked out again.
   */
  async preview(ctx: Ctx, self: string, body: string): Promise<FormulaPreview> {
    const parsed = parseFormula(`=${body}`, FILE_FORMULA_OPTIONS)
    if (parsed === null || !this.opened) return { pending: true }
    const t = this.transient(new Set([self, ...this.dependentsOf(self)]))
    for (let round = 0; ; round++) {
      const world = new Previewing(this, ctx, self, this.todayIs, t)
      const { value } = evaluateFormula(parsed, world, this.options)
      if (world.tooLong) return { tooLong: true }
      if (world.wanted.size === 0 || round > 0 || this.searchRows === null) return world.pending || world.wanted.size > 0 ? { pending: true } : { value }
      for (const node of world.wanted) {
        t.lists.delete(node)
        t.searched.set(node, (await this.searchRows(ctx, node)) ?? [])
      }
      if (!ctx.db.open) return { pending: true }
    }
  }

  /** What a preview reads, for it alone; `loops` read by it, a cycle. */
  private transient(loops: ReadonlySet<string>): Transient {
    return { options: this.options, hash: this.hash, nodes: new Map(), lists: new Map(), searched: new Map(), loops, cells: new Set() }
  }

  /** The workspace's decimal mark, as the keeper reads numbers. */
  decimalMark(): '.' | ',' {
    return this.options.decimalMark
  }

  /** A node's cell as the keeper holds it, read nowhere: a formula's, or one it keeps; undefined for one it doesn't hold. */
  keptCell(node: string): Cell | null | undefined {
    if (this.formulas.has(node)) return { kind: CELL_FORMULA }
    return this.direct.get(node)
  }

  /** The list of a node's rows the keeper keeps, read nowhere. */
  keptList(node: string): KeptList | undefined {
    return this.lists.get(node)
  }

  /** How many rows a kept list holds, when it is read: a search node's results among them. */
  keptLength(node: string): number | null {
    const list = this.lists.get(node)
    return list?.state === 'ready' ? list.length : null
  }

  /** The named formulas' results as the snapshot carries them (2.10): those still pending are left out. */
  snapshotOf(ids: readonly string[]): Map<string, SnapshotFormula> {
    const out = new Map<string, SnapshotFormula>()
    for (const id of ids) {
      const f = this.formulas.get(id)
      if (f?.value === undefined || f.value === null) continue
      out.set(id, snapshotFormula(f.content, f.value, this.options))
    }
    return out
  }

  isFormula(node: string): boolean {
    return this.formulas.has(node)
  }

  /** A node's cell, read once and kept until a change set names it. */
  cell(ctx: Ctx, node: string): Cell | null {
    if (this.formulas.has(node)) return { kind: CELL_FORMULA }
    if (this.direct.has(node)) return this.direct.get(node) ?? null
    const cell = readCells(ctx.db, [node], this.options.decimalMark).get(node)?.cell ?? null
    this.direct.set(node, cell)
    return cell
  }

  /** A formula's result for a world reading it: evaluated first when stale; a cycle when it is on the way; pending travels. */
  resultFor(ctx: Ctx, id: string, world: { pending: boolean }): FormulaValue {
    const f = this.entry(id)
    if (f === undefined) return EMPTY
    const at = this.stack.indexOf(id)
    if (at >= 0) {
      for (let i = at; i < this.stack.length; i++) this.inCycle.add(this.stack[i] ?? '')
      return CYCLE
    }
    if (f.stale) this.evaluate(ctx, f)
    if (f.value === null) {
      world.pending = true
      return EMPTY
    }
    return f.value
  }

  /** The list of `node`'s rows, kept, read now when no formula read it yet. */
  listFor(ctx: Ctx, node: string): KeptList {
    let list = this.lists.get(node)
    if (list !== undefined) return list
    list = new KeptList(node)
    this.lists.set(node, list)
    const kind = nodeKind(ctx.db, node)
    if (kind === undefined) list.state = 'gone'
    else if (kind === 'search') {
      list.search = true
      this.readSearch(ctx, list)
    } else this.readWhole(ctx, list)
    return list
  }

  /** A node's property as a formula reads it (FX4 2.9), recorded on `world`. */
  fieldOf(ctx: Ctx, owner: string, def: string, world: FieldWorld): FormulaValue {
    return this.fields.read(ctx.db, owner, def, world, { mark: this.options.decimalMark, zone: this.zone })
  }

  /** A cell's result for a world reading it: made, kept and worked out when no cell is kept yet. */
  cellResult(ctx: Ctx, key: string, world: { pending: boolean }): FormulaValue {
    this.fields.ensureCell(ctx.db, key)
    return this.resultFor(ctx, key, world)
  }

  /** The formula a cell's key works out, parsed; null for a definition with none. */
  columnOf(ctx: Ctx, key: string): ParsedFormula | null {
    const parts = cellKeyParts(key)
    return parts === null ? null : (this.fields.columnFor(ctx.db, parts.holder, parts.def)?.parsed ?? null)
  }

  /** A node's property worked out now, a cell kept used where there is one, nothing kept (FX4 2.16). */
  fieldNow(ctx: Ctx, holder: string, def: string): KeptFormula {
    if (!this.opened) return { pending: true }
    const world = new Previewing(this, ctx, holder, this.todayIs, this.transient(new Set()))
    const value = world.field(holder, def)
    return world.pending || world.tooLong || world.wanted.size > 0 ? { pending: true } : { value }
  }

  /** The block of a kept list's row, by its index: one statement (FX4 step 4; step 5's columns read it with none). */
  rowBlock(ctx: Ctx, list: KeptList, i: number): string | null {
    return readRowBlock(ctx.db, list.search, list.rowids[i] ?? 0)
  }

  // --- the work -------------------------------------------------------------------

  private reset(): void {
    this.generation++
    this.opened = false
    this.formulas.clear()
    this.lists.clear()
    this.byValue.clear()
    this.byList.clear()
    this.byClock.clear()
    this.direct.clear()
    this.fields.reset()
    this.inCycle.clear()
    this.stack.length = 0
  }

  private register(id: string, content: string, placed: boolean): void {
    this.formulas.set(id, { id, content, parsed: parseFormula(content, FILE_FORMULA_OPTIONS), value: null, stale: true, reads: null, placed })
  }

  private unregister(f: KeptF): void {
    this.setReads(f, null)
    this.formulas.delete(f.id)
  }

  /** The stale set closed over who reads what, each evaluated once; the formulas whose values changed. */
  private settle(ctx: Ctx, pass: Pass): string[] {
    this.close(pass)
    for (const id of pass.stale) {
      const f = this.entry(id)
      if (f !== undefined) f.stale = true
    }
    for (const id of pass.stale) {
      const f = this.entry(id)
      if (f?.stale === true) this.evaluate(ctx, f)
    }
    this.dropUnread()
    const changed = new Set<string>()
    for (const id of pass.stale) {
      const f = this.entry(id)
      if (f === undefined || sameValue(pass.before.get(id) ?? null, f.value)) continue
      changed.add(id)
      // A formula value's holders show it too (FX4 2.14).
      for (const key of f.holders ?? []) changed.add(key)
    }
    this.fields.dropOrphans((f) => {
      this.setReads(f, null)
    })
    return [...changed]
  }

  /** Everything that reads a stale formula's value, or a list holding it, marked stale too, and so on. */
  private close(pass: Pass): void {
    // An array's iterator walks what is pushed onto it as it goes.
    const queue = [...pass.stale]
    for (const id of queue) {
      const readers = [...(this.byValue.get(id) ?? [])]
      for (const list of this.lists.values()) if (list.formulaRows.has(id)) readers.push(...(this.byList.get(list.node) ?? []))
      for (const r of readers) if (pass.mark(r)) queue.push(r)
    }
  }

  private evaluate(ctx: Ctx, f: KeptF): void {
    this.stack.push(f.id)
    const world = new Evaluating(this, ctx, this.fields.selfOf(ctx.db, f), this.todayIs)
    let value: FormulaValue = FORMULA_ERRORS.parse
    let clock = false
    let values: Iterable<string> = []
    try {
      const gate = this.fields.gate(ctx.db, f, world)
      if (gate !== undefined) value = gate
      else if (f.parsed !== null) {
        const ran = evaluateFormula(f.parsed, world, this.options)
        value = ran.value
        clock = ran.reads.clock
        values = ran.reads.values
      }
    } finally {
      this.stack.pop()
    }
    if (this.inCycle.delete(f.id)) value = CYCLE
    f.value = world.pending ? null : value
    f.stale = false
    this.setReads(f, { values: new Set([...values, ...world.values]), lists: world.lists, whole: world.whole, clock, holders: world.holders, defs: world.defs })
  }

  private setReads(f: KeptF, reads: Reads | null): void {
    const was = f.reads
    if (was !== null) {
      for (const id of was.values) this.unindex(this.byValue, id, f.id)
      for (const id of was.lists) this.unindex(this.byList, id, f.id)
      if (was.clock) this.byClock.delete(f.id)
      this.fields.index(f.id, was, false)
    }
    f.reads = reads
    if (reads === null) return
    for (const id of reads.values) this.index(this.byValue, id, f.id)
    for (const id of reads.lists) this.index(this.byList, id, f.id)
    if (reads.clock) this.byClock.add(f.id)
    this.fields.index(f.id, reads, true)
  }

  private index(map: Map<string, Set<string>>, key: string, id: string): void {
    let set = map.get(key)
    if (set === undefined) map.set(key, (set = new Set()))
    set.add(id)
  }

  private unindex(map: Map<string, Set<string>>, key: string, id: string): void {
    const set = map.get(key)
    if (set === undefined) return
    set.delete(id)
    if (set.size === 0) map.delete(key)
  }

  /** The lists no formula reads any more, let go. */
  private dropUnread(): void {
    for (const [node, list] of this.lists) {
      if (this.byList.has(node)) continue
      this.setColumns(list, null)
      this.lists.delete(node)
    }
  }

  /** The first build: each pending formula evaluated, a slice of 8 ms at a time. */
  private build(ctx: Ctx): void {
    const generation = this.generation
    const done = new Promise<void>((resolve) => {
      const slice = () => {
        if (generation !== this.generation || !ctx.db.open) {
          resolve()
          return
        }
        const start = performance.now()
        for (const f of this.formulas.values()) {
          if (!f.stale) continue
          this.evaluate(ctx, f)
          if (performance.now() - start > SLICE_MS) {
            setImmediate(slice)
            return
          }
        }
        this.dropUnread()
        resolve()
        this.heard('all')
      }
      setImmediate(slice)
    })
    this.track(done)
  }

  private track(p: Promise<void>): void {
    this.out.add(p)
    void p.finally(() => this.out.delete(p))
  }

  /** A list read whole: here, or on the search thread when it is long and there is one; its readers worked out when it lands. */
  private readWhole(ctx: Ctx, list: KeptList): boolean {
    const db = ctx.db
    const mark = this.options.decimalMark
    if (this.wholeRows === null || listLength(db, list.node) <= this.limits.thread) {
      this.setColumns(list, readListColumns(db, list.node, mark, this.hash))
      return false
    }
    this.readLate(ctx, list, async () => {
      while (this.gate.waiting !== null) await this.gate.waiting
      const read = await this.wholeRows?.(list.node, mark)
      return read === null || read === undefined ? readListColumns(db, list.node, mark, this.hash) : read.columns
    })
    return true
  }

  /** A search node's results read, with each row's cell. */
  private readSearch(ctx: Ctx, list: KeptList): boolean {
    const rows = this.searchRows
    this.readLate(ctx, list, async () => {
      const ids = rows === null ? null : await rows(ctx, list.node)
      if (ids === null || !ctx.db.open) return null
      return readSearchColumns(ctx.db, ids, this.options.decimalMark, this.hash)
    })
    return true
  }

  /** A read that lands later: the list's readers worked out then, and the windows told; read again when a change set named it meanwhile. */
  private readLate(ctx: Ctx, list: KeptList, read: () => Promise<ListColumns | null>): void {
    const generation = this.generation
    list.out = true
    list.touched = false
    const landed = (async () => {
      let columns: ListColumns | null = null
      try {
        columns = await read()
      } catch (err) {
        console.error(`[formulas] the rows of ${list.node} could not be read; its formulas read none:`, err)
      }
      if (generation !== this.generation || this.lists.get(list.node) !== list || !ctx.db.open) return
      list.out = false
      if (list.takeTouched()) {
        const later = list.search ? this.readSearch(ctx, list) : this.readWhole(ctx, list)
        if (later) return
      } else this.setColumns(list, columns)
      const pass = new Pass(this.entry)
      this.listStale(list.node, pass)
      const changed = this.settle(ctx, pass)
      if (changed.length > 0) this.heard(changed)
    })()
    this.track(landed)
  }

  /** A list's columns set from a read, or let go with null (its node gone). */
  private setColumns(list: KeptList, columns: ListColumns | null): void {
    list.set(columns)
  }

  /**
   * A long list's rows a change set names, placed alone: each one's rows
   * taken out, and its live rows under the list read and put back by a
   * binary search on their place, the other rows' places read by rowid.
   */
  private place(ctx: Ctx, list: KeptList, named: readonly string[]): void {
    const names = new Set(named)
    // The rows the names' hashes find, confirmed by their placements: gone, moved out, or one of the names.
    const maybe = [...new Set(named.flatMap((id) => list.rowsHashed(this.hash(id))))]
    const placements = readPlacementsByRowid(
      ctx.db,
      maybe.map((i) => list.rowids[i] ?? 0),
    )
    const gone = new Set(
      maybe.filter((i) => {
        const p = placements.get(list.rowids[i] ?? 0)
        return p?.parent !== list.node || names.has(p.block)
      }),
    )
    const { columns: joined, positions } = readNamedRows(ctx.db, list.node, [...names], this.options.decimalMark, this.hash)
    const keep: number[] = []
    for (let i = 0; i < list.length; i++) if (!gone.has(i)) keep.push(i)
    const placed: PlacedRow[] = []
    for (let j = 0; j < joined.rowids.length; j++) {
      placed.push({ at: this.slotOf(ctx, list, keep, positions[j] ?? '', joined.rowids[j] ?? 0), from: joined, j })
    }
    list.splice(gone, placed)
  }

  /** Where a row at `position` and `rowid` goes among the rows kept: the index of the first kept row after it. */
  private slotOf(ctx: Ctx, list: KeptList, keep: readonly number[], position: string, rowid: number): number {
    let lo = 0
    let hi = keep.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      const theirRowid = list.rowids[keep[mid] ?? 0] ?? 0
      const theirs = placeOfRowid(ctx.db, theirRowid) ?? ''
      if (theirs < position || (theirs === position && theirRowid < rowid)) lo = mid + 1
      else hi = mid
    }
    return lo
  }
}

/**
 * Each id's value as a link to it yields it (`read_formula_values`): a
 * formula's kept result or pending, any other node's own value. Nothing
 * with no keeper, as in a past version.
 */
export function readFormulaValues(ctx: Ctx, ids: readonly string[]): Record<string, KeptFormula> {
  return ctx.formulas?.valuesOf(ctx, ids) ?? {}
}

/** A formula's result as the snapshot carries it (2.10): its name, and its value as it shows at rest, or its error's token and words. */
function snapshotFormula(content: string, value: FormulaValue, options: FormulaOptions): SnapshotFormula {
  const { name, shown } = formulaRowShown(content, value, options)
  const out: SnapshotFormula = name === null ? {} : { name }
  if (shown.error !== undefined) out.error = { token: shown.error.code, words: shown.error.words }
  else out.value = shown.text
  return out
}

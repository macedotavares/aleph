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
// Each list read is kept as columns: its rows' blocks and placement rowids in
// the list's order, each row's own value as a kind in a byte and a number in
// a double, and the values of the rows that are no number by block. A count
// of the list rows each block stands in, across the lists, says at once
// whether a write names a row any formula reads, with no statement.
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
  FORMULA_KIND,
  errorDetail,
  evaluateFormula,
  formulaOptionsOfNumbers,
  formulaShown,
  formulaShownText,
  labelOf,
  contentToPlainText,
  parseFormula,
  dayString,
  hostTimeZone,
  wallTime,
  type ChangeSet,
  type FormulaOptions,
  type FormulaValue,
  type FormulaWorld,
  type KeptFormula,
  type ParsedFormula,
  type SnapshotFormula,
} from '@aleph/shared'
import { numbersFromIndex, settingsFromIndex } from '../workspace-settings.js'
import {
  CELL_EMPTY,
  CELL_FORMULA,
  CELL_LINK,
  CELL_NUMBER,
  CELL_VALUE,
  firstPlace,
  listLength,
  nodeKind,
  placeOfRowid,
  readCells,
  readFormulas,
  readFormulasAmong,
  readListColumns,
  readNamedRows,
  type Cell,
  type ListColumns,
} from './formula-world.js'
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

/** What a change set names that the keeper reads; `formulaRows` the drain's own. */
export type FormulaChanges = Pick<ChangeSet, 'blocks' | 'places' | 'lists' | 'results' | 'all'> & { formulaRows?: readonly string[] }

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

/** What one formula read, the last time it was evaluated. */
interface Reads {
  values: ReadonlySet<string>
  lists: ReadonlySet<string>
  clock: boolean
}

interface KeptF {
  readonly id: string
  content: string
  parsed: ParsedFormula | null
  /** Null while pending. */
  value: FormulaValue | null
  stale: boolean
  reads: Reads | null
}

/** A list a formula reads, as columns. */
class KeptList {
  search = false
  /** `reading`: its first read is out, and its readers are pending. `gone`: its node is gone, and it has no rows. */
  state: 'ready' | 'reading' | 'gone' = 'reading'
  /** A read out; `touched` when a change set named the list meanwhile, so the read lands and is made again. */
  out = false
  touched = false
  blocks: string[] = []
  rowids = new Float64Array(0)
  kinds = new Uint8Array(0)
  nums = new Float64Array(0)
  /** The value, or the link's target, of each row whose cell is no number, by block. */
  own = new Map<string, FormulaValue | string>()
  /** The rows that are formulas: a change of their value reaches this list's readers. */
  formulaRows = new Set<string>()
  /** A block stands in more than one row: a change set's rows are read whole. */
  dupes = false

  constructor(readonly node: string) {}

  /** Whether a change set named the list while its read was out, cleared. */
  takeTouched(): boolean {
    const was = this.touched
    this.touched = false
    return was
  }
}

/** One pass's work: the formulas marked stale, each with its value before. */
class Pass {
  readonly stale = new Set<string>()
  readonly before = new Map<string, FormulaValue | null>()

  constructor(private readonly formulas: ReadonlyMap<string, KeptF>) {}

  /** `id` marked stale, when it is a formula; whether it was new to the pass. */
  mark(id: string): boolean {
    const f = this.formulas.get(id)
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

const CYCLE = FORMULA_ERRORS.cycle
const TRASHED = FORMULA_ERRORS.trashed
const EMPTY: FormulaValue = { kind: 'empty' }

/** Whether two results are the same, pending included. */
function sameValue(a: FormulaValue | null, b: FormulaValue | null): boolean {
  if (a === null || b === null) return a === b
  return JSON.stringify(a) === JSON.stringify(b)
}

/** One evaluation's world: FX1's door to the keeper's lists and cells, recording what it read beyond the evaluator's own. */
class Evaluating implements FormulaWorld {
  readonly values = new Set<string>()
  readonly lists = new Set<string>()
  pending = false
  /** The list last read, whose rows the evaluator reads next, in order. */
  private hint: KeptList | null = null
  private cursor = 0
  private readonly hops = new Set<string>()

  constructor(
    private readonly keeper: FormulaKeeper,
    private readonly ctx: Ctx,
    readonly self: string,
    readonly today: string,
  ) {}

  value(node: string): FormulaValue {
    const list = this.hint
    if (list !== null) {
      // The evaluator reads a list's rows in order, the formula's own left out.
      for (let i = this.cursor; i < this.cursor + 2 && i < list.blocks.length; i++) {
        if (list.blocks[i] !== node) continue
        this.cursor = i + 1
        return this.resolve(node, this.keeper.cellAt(list, i))
      }
    }
    return this.direct(node)
  }

  private direct(node: string): FormulaValue {
    this.values.add(node)
    return this.resolve(node, this.keeper.cell(this.ctx, node))
  }

  private resolve(node: string, cell: Cell | null): FormulaValue {
    if (cell === null) return TRASHED
    switch (cell.kind) {
      case CELL_NUMBER:
        return { kind: 'number', value: cell.num }
      case CELL_EMPTY:
        return EMPTY
      case CELL_VALUE:
        return cell.value
      case CELL_FORMULA:
        return this.keeper.resultFor(this.ctx, node, this)
      case CELL_LINK: {
        // A lone mention is the node: one hop at a time, guarded against a ring of them.
        if (cell.target === node || this.hops.has(cell.target)) return CYCLE
        this.hops.add(node)
        try {
          return this.direct(cell.target)
        } finally {
          this.hops.delete(node)
        }
      }
    }
  }

  isFormula(node: string): boolean {
    return this.keeper.isFormula(node)
  }

  rows(node: string): readonly string[] | null {
    const list = this.keeper.listFor(this.ctx, node)
    this.lists.add(node)
    return this.shown(list, list.blocks)
  }

  above(node: string): readonly string[] {
    const place = firstPlace(this.ctx.db, node)
    if (place === null) return []
    const list = this.keeper.listFor(this.ctx, place.parent)
    this.lists.add(place.parent)
    const at = list.rowids.indexOf(place.rowid)
    return this.shown(list, at < 0 ? [] : list.blocks.slice(0, at)) ?? []
  }

  private shown(list: KeptList, rows: readonly string[]): readonly string[] | null {
    this.hint = null
    if (list.state === 'reading') {
      this.pending = true
      return []
    }
    if (list.state === 'gone') return null
    this.hint = list
    this.cursor = 0
    return rows
  }

  field(): FormulaValue {
    return FORMULA_ERRORS.name
  }
}

/** The open workspace's formulas, their values kept current. */
export class FormulaKeeper {
  private readonly formulas = new Map<string, KeptF>()
  private readonly lists = new Map<string, KeptList>()
  private readonly byValue = new Map<string, Set<string>>()
  private readonly byList = new Map<string, Set<string>>()
  private readonly byClock = new Set<string>()
  /** The kept lists each block stands in, once a row (2.4's map from each row to the lists that hold it); one list held bare. */
  private readonly holders = new Map<string, KeptList | KeptList[]>()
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

  /**
   * `wholeRows`: where a long list is read whole, the search thread; without
   * it, here. `searchRows`: a search node's results. `heard`: the formulas
   * whose values changed outside a change set. `limits`: the lengths a test
   * lowers, so its lists take the long path.
   */
  constructor({
    wholeRows = null,
    searchRows = null,
    heard = () => {},
    limits = {},
  }: { wholeRows?: WholeRows | null; searchRows?: SearchRows | null; heard?: ValuesHeard; limits?: Partial<Limits> } = {}) {
    this.wholeRows = wholeRows
    this.searchRows = searchRows
    this.heard = heard
    this.limits = { whole: WHOLE_LIST, moved: MOVED_ROWS, thread: THREAD_LIST, ...limits }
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
    for (const [id, content] of readFormulas(db)) this.register(id, content)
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

  /** What a change set changed: the formulas whose values it changed. */
  take(ctx: Ctx, changes: FormulaChanges): string[] {
    if (changes.all === true) {
      this.rebuild(() => ctx)
      return []
    }
    if (!this.opened) return []
    const rows = changes.formulaRows ?? []
    if (this.formulas.size === 0 && rows.length === 0) return []
    const pass = new Pass(this.formulas)
    if (rows.length > 0) this.takeFormulaRows(ctx, rows, pass)
    const named = [...new Set([...changes.blocks, ...changes.places])]
    const { cells, again } = this.takeNamed(changes, named, pass)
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
      if (places.has(id)) pass.mark(id)
      if (this.holders.has(id)) cells.push(id)
      if (blocks.has(id) && this.lists.has(id)) again.add(id)
    }
    for (const node of changes.lists) if (node !== null && this.lists.has(node)) again.add(node)
    return { cells, again }
  }

  /** The formulas made, changed, turned back, trashed or restored, read again; their readers stale. */
  private takeFormulaRows(ctx: Ctx, rows: readonly string[], pass: Pass): void {
    const now = readFormulasAmong(ctx.db, rows)
    for (const id of rows) {
      const text = now.get(id)
      const f = this.formulas.get(id)
      this.direct.delete(id)
      this.readersStale(id, pass)
      if (text === undefined) {
        if (f !== undefined) this.unregister(f)
      } else if (f === undefined) {
        this.register(id, text)
        pass.mark(id)
      } else if (f.content !== text) {
        f.content = text
        f.parsed = parseFormula(text, FILE_FORMULA_OPTIONS)
        pass.mark(id)
      }
    }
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
    const whole = change.trashed || list.state !== 'ready' || list.dupes || list.blocks.length <= this.limits.whole || change.named.length > this.limits.moved
    if (whole) this.readWhole(ctx, list)
    else this.place(ctx, list, change.named)
    this.listStale(node, pass)
  }

  /** The cells of rows a formula reads, read again in place; their lists' readers stale. */
  private cellsAgain(ctx: Ctx, named: readonly string[], pass: Pass): void {
    const ids = named.filter((id) => this.holders.has(id))
    if (ids.length === 0) return
    const read = readCells(ctx.db, ids, this.options.decimalMark)
    for (const [list, held] of this.holding(ids)) {
      if (list.state !== 'ready' || !this.setCells(list, held, read)) continue
      if (list.out) list.touched = true
      this.listStale(list.node, pass)
    }
  }

  /** The lists that hold the named rows, each with the rows it holds: a row of a short list never walks a long one. */
  private holding(ids: readonly string[]): Map<KeptList, string[]> {
    const among = new Map<KeptList, string[]>()
    for (const id of ids) {
      const held = this.holders.get(id)
      for (const list of Array.isArray(held) ? held : held === undefined ? [] : [held]) {
        const named = among.get(list) ?? []
        if (!named.includes(id)) named.push(id)
        among.set(list, named)
      }
    }
    return among
  }

  /** Each named row's cell set where the list holds it; whether it holds any. */
  private setCells(list: KeptList, ids: readonly string[], read: ReadonlyMap<string, Cell | null>): boolean {
    let held = false
    for (const id of ids) {
      for (let i = list.blocks.indexOf(id); i >= 0; i = list.blocks.indexOf(id, i + 1)) {
        this.setCell(list, i, read.get(id) ?? null)
        held = true
      }
    }
    return held
  }

  /** Local midnight: every formula that reads the clock worked out again; the formulas whose values changed. */
  midnight(ctx: Ctx, now: Date = new Date()): string[] {
    if (!this.opened) return []
    this.todayIs = todayIn(now, this.zone)
    const pass = new Pass(this.formulas)
    for (const id of this.byClock) pass.mark(id)
    return this.settle(ctx, pass)
  }

  /** A formula row's fact, as a row a list read brings carries it; undefined for a block that is no formula. */
  fact(id: string): KeptFormula | undefined {
    const f = this.formulas.get(id)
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
      const world = new Evaluating(this, ctx, id, this.todayIs)
      const value = world.value(id)
      out[id] = world.pending ? { pending: true } : { value }
      // A cell no formula reads isn't kept.
      for (const read of world.values) if (!this.byValue.has(read)) this.direct.delete(read)
    }
    return out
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
    const cell = readCells(ctx.db, [node], this.options.decimalMark).get(node) ?? null
    this.direct.set(node, cell)
    return cell
  }

  /** The cell of a list's row `i`. */
  cellAt(list: KeptList, i: number): Cell | null {
    const block = list.blocks[i] ?? ''
    switch (list.kinds[i]) {
      case CELL_NUMBER:
        return { kind: CELL_NUMBER, num: list.nums[i] ?? 0 }
      case CELL_EMPTY:
        return { kind: CELL_EMPTY }
      case CELL_FORMULA:
        return this.formulas.has(block) ? { kind: CELL_FORMULA } : { kind: CELL_EMPTY }
      case CELL_LINK: {
        const target = list.own.get(block)
        return typeof target === 'string' ? { kind: CELL_LINK, target } : { kind: CELL_EMPTY }
      }
      default: {
        const v = list.own.get(block)
        return v === undefined || typeof v === 'string' ? { kind: CELL_EMPTY } : { kind: CELL_VALUE, value: v }
      }
    }
  }

  /** A formula's result for a world reading it: evaluated first when stale; a cycle when it is on the way; pending travels. */
  resultFor(ctx: Ctx, id: string, world: Evaluating): FormulaValue {
    const f = this.formulas.get(id)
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

  // --- the work -------------------------------------------------------------------

  private reset(): void {
    this.generation++
    this.opened = false
    this.formulas.clear()
    this.lists.clear()
    this.byValue.clear()
    this.byList.clear()
    this.byClock.clear()
    this.holders.clear()
    this.direct.clear()
    this.inCycle.clear()
    this.stack.length = 0
  }

  private register(id: string, content: string): void {
    this.formulas.set(id, { id, content, parsed: parseFormula(content, FILE_FORMULA_OPTIONS), value: null, stale: true, reads: null })
  }

  private unregister(f: KeptF): void {
    this.setReads(f, null)
    this.formulas.delete(f.id)
  }

  /** The stale set closed over who reads what, each evaluated once; the formulas whose values changed. */
  private settle(ctx: Ctx, pass: Pass): string[] {
    this.close(pass)
    for (const id of pass.stale) {
      const f = this.formulas.get(id)
      if (f !== undefined) f.stale = true
    }
    for (const id of pass.stale) {
      const f = this.formulas.get(id)
      if (f?.stale === true) this.evaluate(ctx, f)
    }
    this.dropUnread()
    return [...pass.stale].filter((id) => {
      const f = this.formulas.get(id)
      return f !== undefined && !sameValue(pass.before.get(id) ?? null, f.value)
    })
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
    const world = new Evaluating(this, ctx, f.id, this.todayIs)
    let value: FormulaValue = FORMULA_ERRORS.parse
    let clock = false
    let values: Iterable<string> = []
    try {
      if (f.parsed !== null) {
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
    this.setReads(f, { values: new Set([...values, ...world.values]), lists: world.lists, clock })
  }

  private setReads(f: KeptF, reads: Reads | null): void {
    const was = f.reads
    if (was !== null) {
      for (const id of was.values) this.unindex(this.byValue, id, f.id)
      for (const id of was.lists) this.unindex(this.byList, id, f.id)
      if (was.clock) this.byClock.delete(f.id)
    }
    f.reads = reads
    if (reads === null) return
    for (const id of reads.values) this.index(this.byValue, id, f.id)
    for (const id of reads.lists) this.index(this.byList, id, f.id)
    if (reads.clock) this.byClock.add(f.id)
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
      this.setColumns(list, readListColumns(db, list.node, mark))
      return false
    }
    this.readLate(ctx, list, async () => {
      while (this.gate.waiting !== null) await this.gate.waiting
      const read = await this.wholeRows?.(list.node, mark)
      return read === null || read === undefined ? readListColumns(db, list.node, mark) : read.columns
    })
    return true
  }

  /** A search node's results read, with each row's cell. */
  private readSearch(ctx: Ctx, list: KeptList): boolean {
    const rows = this.searchRows
    this.readLate(ctx, list, async () => {
      const ids = rows === null ? null : await rows(ctx, list.node)
      if (ids === null || !ctx.db.open) return null
      const cells = readCells(ctx.db, ids, this.options.decimalMark)
      const out: ListColumns = { blocks: [], rowids: [], kinds: [], nums: [], own: [] }
      for (const id of ids) {
        const cell = cells.get(id) ?? null
        if (cell === null) continue
        out.blocks.push(id)
        out.rowids.push(0)
        out.kinds.push(cell.kind)
        out.nums.push(cell.kind === CELL_NUMBER ? cell.num : 0)
        if (cell.kind === CELL_VALUE) out.own.push([id, cell.value])
        else if (cell.kind === CELL_LINK) out.own.push([id, cell.target])
      }
      return out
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
      const pass = new Pass(this.formulas)
      this.listStale(list.node, pass)
      const changed = this.settle(ctx, pass)
      if (changed.length > 0) this.heard(changed)
    })()
    this.track(landed)
  }

  /** A list's columns set from a read, or let go with null (its node gone); the counts of the rows each block stands in follow. */
  private setColumns(list: KeptList, columns: ListColumns | null): void {
    for (const block of list.blocks) this.release(block, list)
    list.own.clear()
    list.formulaRows.clear()
    list.dupes = false
    if (columns === null) {
      list.state = 'gone'
      list.blocks = []
      list.rowids = new Float64Array(0)
      list.kinds = new Uint8Array(0)
      list.nums = new Float64Array(0)
      return
    }
    list.state = 'ready'
    list.blocks = columns.blocks
    list.rowids = Float64Array.from(columns.rowids)
    list.kinds = Uint8Array.from(columns.kinds)
    list.nums = Float64Array.from(columns.nums)
    for (const [block, v] of columns.own) list.own.set(block, v)
    const seen = new Set<string>()
    for (let i = 0; i < list.blocks.length; i++) {
      const block = list.blocks[i] ?? ''
      if (seen.has(block)) list.dupes = true
      seen.add(block)
      this.hold1(block, list)
      if (list.kinds[i] === CELL_FORMULA) list.formulaRows.add(block)
    }
  }

  /** `block` stands in a row of `list`. */
  private hold1(block: string, list: KeptList): void {
    const held = this.holders.get(block)
    if (held === undefined) this.holders.set(block, list)
    else if (Array.isArray(held)) held.push(list)
    else this.holders.set(block, [held, list])
  }

  /** A row of `list` that `block` stood in is gone. */
  private release(block: string, list: KeptList): void {
    const held = this.holders.get(block)
    if (held === list) this.holders.delete(block)
    else if (Array.isArray(held)) {
      const at = held.indexOf(list)
      if (at >= 0) held.splice(at, 1)
      if (held.length === 1) this.holders.set(block, held[0] ?? list)
    }
  }

  /** Row `i`'s cell set from a read; null for a row gone (the list's own read takes it away). */
  private setCell(list: KeptList, i: number, cell: Cell | null): void {
    const block = list.blocks[i] ?? ''
    list.own.delete(block)
    list.formulaRows.delete(block)
    const kind = cell === null ? CELL_EMPTY : cell.kind
    list.kinds[i] = kind
    list.nums[i] = cell?.kind === CELL_NUMBER ? cell.num : 0
    if (cell?.kind === CELL_VALUE) list.own.set(block, cell.value)
    else if (cell?.kind === CELL_LINK) list.own.set(block, cell.target)
    else if (kind === CELL_FORMULA) list.formulaRows.add(block)
  }

  /**
   * A long list's rows a change set names, placed alone: each one's rows
   * taken out, and its live rows under the list read and put back by a
   * binary search on their place, the other rows' places read by rowid.
   */
  private place(ctx: Ctx, list: KeptList, named: readonly string[]): void {
    const names = new Set(named)
    const { columns: joined, positions } = readNamedRows(ctx.db, list.node, [...names], this.options.decimalMark)
    const keep: number[] = []
    list.blocks.forEach((block, i) => {
      if (!names.has(block)) keep.push(i)
    })
    const slots = new Map<number, number[]>()
    for (let j = 0; j < joined.blocks.length; j++) {
      const k = this.slotOf(ctx, list, keep, positions[j] ?? '', joined.rowids[j] ?? 0)
      slots.set(k, [...(slots.get(k) ?? []), j])
    }
    const out: ListColumns = { blocks: [], rowids: [], kinds: [], nums: [], own: [] }
    const joinedOwn = new Map(joined.own)
    for (let k = 0; k <= keep.length; k++) {
      for (const j of slots.get(k) ?? []) pushRow(out, joined, j, joinedOwn)
      const i = keep[k]
      if (i !== undefined) pushRow(out, list, i, list.own)
    }
    this.setColumns(list, out)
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

/** Row `i` of `from` pushed onto `out`, with its own value from `own`. */
function pushRow(
  out: ListColumns,
  from: { blocks: readonly string[]; rowids: ArrayLike<number>; kinds: ArrayLike<number>; nums: ArrayLike<number> },
  i: number,
  own: ReadonlyMap<string, FormulaValue | string>,
): void {
  const block = from.blocks[i] ?? ''
  out.blocks.push(block)
  out.rowids.push(from.rowids[i] ?? 0)
  out.kinds.push(from.kinds[i] ?? CELL_EMPTY)
  out.nums.push(from.nums[i] ?? 0)
  const v = own.get(block)
  if (v !== undefined) out.own.push([block, v])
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
  const parsed = parseFormula(content, FILE_FORMULA_OPTIONS)
  const name = parsed?.name ?? null
  const out: SnapshotFormula = name === null ? {} : { name: labelOf(content, FORMULA_KIND, contentToPlainText) }
  const shownText = formulaShownText(content, options)
  const shown = formulaShown(value, options, errorDetail(shownText, parseFormula(shownText, options)))
  if (shown.error !== undefined) out.error = { token: shown.error.code, words: shown.error.words }
  else out.value = shown.text
  return out
}

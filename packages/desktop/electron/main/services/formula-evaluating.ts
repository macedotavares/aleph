// One formula's evaluation over the keeper's lists and cells (FX2,
// docs/plans/fx2-formula-rows.md 2.4), and a preview's, which keeps nothing
// (FX3, docs/plans/fx3-picking-and-pointing.md 2.4). `formula-kept.ts` holds
// the keeper these read through `KeeperReads`. A built-in column (FX6, D16:
// `@day`, which DAYOF reads) comes through `field` and `across` as a property
// does, and branches there to `formula-built-ins.ts`.
//
// A row of a property's column whose formula reads a list from the graph with
// THIS (`REFS(THIS)`, FX6, D22) reads that list when asked and keeps none
// (`RowEvaluating`): a column over 10,000 carriers keeps no 10,000 lists, and
// a change set finds the rows to work out again by the rules of
// `formula-field-columns.ts` (`ColumnWork.graphStale`).
//
// A formula whose result is a list yields its summary as a value, and its
// items through `items` (FX6, D15, D20), which the keeper works out again in
// a world of the formula's own (`inner`, `formula-list-results.ts`): what
// that world reads is this one's read too, and this one is pending when it
// is. Where one value has to stand (a row of a list, a property's value) a
// list is `#VALUE!`.
//
// A node's own property holding several values is the list of them where a
// list is taken (backlog #31): the evaluator asks `across` by the values key
// (`formulaValuesKey`), and the keeper's properties answer it (`ownValues`),
// keeping no list.

import {
  FORMULA_ERRORS,
  cellKeyParts,
  isFormulaBuiltInField,
  isFormulaSourceKey,
  formulaSourceOf,
  type FormulaAncestor,
  type FormulaAncestorBy,
  evaluateFormula,
  oneValue,
  type FormulaColumn,
  type FormulaList,
  type FormulaOptions,
  type FormulaResult,
  type FormulaRow,
  type FormulaSource,
  type FormulaValue,
  type FormulaWorld,
  type KeptFormula,
  type ParsedFormula,
  formulaValuesKeyOf,
} from '@aleph/shared'
import { builtInOf, fillBuiltIn } from './formula-built-ins.js'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, CELL_VALUE, type Cell } from './formula-cells.js'
import { ASK, FieldColumn, KeptList, type ColumnCell, type RowHash } from './formula-columns.js'
import type { FieldWorld, KeptFields, Reads, Slot } from './formula-fields.js'
import { ColumnView, RowsView, itemsColumn, sameEverywhere } from './formula-column-view.js'
import { readGraphColumns, readGraphUpTo } from './formula-graph-lists.js'
import { RowsAsked } from './formula-rows-asked.js'
import { lineageOf, listKindOf, readTagColumns } from './formula-tag-lists.js'
import {
  firstPlace,
  readAncestor,
  readCellsAt,
  type AncestorRead,
  readListColumns,
  readNodes,
  readRowsNow,
  readSearchColumns,
  type NodeRead,
} from './formula-world.js'
import type { Ctx } from './context.js'

/** A preview reads a list it doesn't keep up to this length, and sums a kept one up to the next (FX3 2.3). */
const PREVIEW_READ = 5_000
const PREVIEW_KEPT = 100_000

export const CYCLE = FORMULA_ERRORS.cycle
const TRASHED = FORMULA_ERRORS.trashed
export const EMPTY: FormulaValue = { kind: 'empty' }

/** What an evaluation reads of the keeper (`FormulaKeeper`). */
export interface KeeperReads {
  /** A node's cell, read once and kept until a change set names it. */
  cell(ctx: Ctx, node: string): Cell | null
  /** A formula's result for a world reading it, a list's summary for one whose result is a list (FX6, D20): pending travels by `world.pending`; for a window's read (`kept`), the kept value of one that waits for a pause (#1713). */
  resultFor(ctx: Ctx, id: string, world: { pending: boolean; kept?: boolean }): FormulaResult
  /** The items of the formula `id`, whose result is a list, for the formula `world` works out (FX6, D15); null for a cycle or a read still out. */
  itemsFor(ctx: Ctx, id: string, world: Evaluating): FormulaList | null
  /** The list of a node's rows, kept, read now when no formula read it yet; a list read from the graph by its source's key (FX6, D13). */
  listFor(ctx: Ctx, node: string): KeptList
  /** The rows of a list that are a node's and no formula's: where THIS stands in a list that leaves it out (FX6, D9, D14). */
  rowsBeing(ctx: Ctx, list: KeptList, id: string): readonly number[]
  isFormula(node: string): boolean
  fact(id: string): KeptFormula | undefined
  /** `fact`, one that waits for a pause worked out first (#1713). */
  factNow(id: string): KeptFormula | undefined
  /** The workspace's decimal mark. */
  decimalMark(): '.' | ','
  /** A node's cell as the keeper holds it, read nowhere; undefined for one it doesn't hold. */
  keptCell(node: string): Cell | null | undefined
  /** The list of a node's rows the keeper keeps, read nowhere. */
  keptList(node: string): KeptList | undefined
  /** A node's property as a formula reads it (FX4 2.9), recorded on `world`. */
  fieldOf(ctx: Ctx, owner: string, def: string, world: FieldWorld): FormulaValue
  /** The properties read: every value of one holding several, where a list is taken (backlog #31). */
  readonly fields: Pick<KeptFields, 'values'>
  /** A cell's result for a world reading it, kept: pending travels by `world.pending`. */
  cellResult(ctx: Ctx, key: string, world: { pending: boolean }): FormulaValue
  /** The formula a cell's key works out, parsed; null for a definition with none. */
  columnOf(ctx: Ctx, key: string): ParsedFormula | null
  /** The block of a kept list's row, by its index; null for one gone. */
  rowBlock(ctx: Ctx, list: KeptList, i: number): string | null
  /** A property of a kept list's row, by its index, read from the list's column of it (FX4 2.13), recorded on `world`. */
  fieldAt(ctx: Ctx, list: KeptList, i: number, def: string, world: Evaluating): FormulaValue
  /** A property across a kept list's rows before `upTo` at once, from the list's column of it (FX4 step 7), recorded on `world`. */
  across(ctx: Ctx, list: KeptList, upTo: number, def: string, world: Evaluating): FormulaColumn
  /** A stored column's rows read from their value blocks, for a formula asking a value the column holds none of (FX4 step 7). */
  fieldCells(ctx: Ctx, list: KeptList, column: FieldColumn, rows: readonly number[]): ColumnCell[]
  /** A built-in column across a kept list (FX6, D23), kept with the list, its stale rows filled as far as they go now: out while a long one is filled. */
  builtIn(ctx: Ctx, list: KeptList, def: string): FieldColumn
}

const NO_ROWS = sameEverywhere(0, EMPTY)

/** One evaluation's world: FX1's door to the keeper's lists and cells, recording what it read beyond the evaluator's own. */
export class Evaluating implements FormulaWorld, FieldWorld {
  readonly values: Set<string>
  /** The nodes whose properties it read, and the definitions (FX4). */
  readonly holders: Set<string>
  readonly defs: Set<string>
  readonly lists: Set<string>
  /** The lists read whole: the others were read up to the formula's place (ABOVE). */
  readonly whole: Set<string>
  private stillOut = false
  /** A window's read of a value: a formula that waits for a pause gives the value it keeps, and is not worked out for it (#1713). */
  kept = false
  /** THIS's slots, read with a cell's evaluation (FX4 step 7): none kept. */
  slots: ReadonlyMap<string, Slot> | null = null
  /** The list whose rows were handed out last: a row named by a number is its row. */
  protected listed: KeptList | null = null
  /** A cell's or a column row's world: THIS's rows are read when asked, as ids, and kept nowhere (FX4 step 7). */
  ownRows = false
  /** How a cell's world reads THIS's rows: with the other cells' of its pass (`FormulaFields.rowsOf`); a column row's alone. */
  rowsRead: ((node: string) => Array<[string, Cell]> | null) | null = null
  private readonly rowCells = new Map<string, Cell>()
  private readonly hops = new Set<FormulaRow>()
  /** The values read from blocks for this evaluation, by the list or the column they are rows of: none is kept (FX4 step 7). */
  private readonly askedRows = new Map<KeptList, RowsAsked<Cell>>()
  private readonly askedFields = new Map<FieldColumn, RowsAsked<ColumnCell>>()
  /** What the reads of the nodes above walked, and each read's answer by its node and its way (#1576). */
  readonly placed: Set<string>
  readonly tagged: Set<string>
  readonly lineage: Set<string>
  private readonly ancestors = new Map<string, FormulaAncestor>()

  /** `outer`: the world whose formula links the list this one works out (FX6, D15), which records what this one reads. */
  constructor(
    protected readonly keeper: KeeperReads,
    protected readonly ctx: Ctx,
    public self: string,
    readonly today: string,
    private readonly outer: Evaluating | null = null,
  ) {
    this.values = outer?.values ?? new Set()
    this.holders = outer?.holders ?? new Set()
    this.defs = outer?.defs ?? new Set()
    this.lists = outer?.lists ?? new Set()
    this.whole = outer?.whole ?? new Set()
    this.placed = outer?.placed ?? new Set()
    this.tagged = outer?.tagged ?? new Set()
    this.lineage = outer?.lineage ?? new Set()
  }

  /** Whether a read is still out: the world a linked list is worked out for is pending with the one that works it out. */
  get pending(): boolean {
    return this.stillOut
  }

  set pending(out: boolean) {
    this.stillOut = out
    if (out && this.outer !== null) this.outer.pending = true
  }

  /** A world for the formula of `self`, whose items this one's formula reads (FX6, D15). */
  inner(self: string): Evaluating {
    return new Evaluating(this.keeper, this.ctx, self, this.today, this)
  }

  /**
   * The items of the formula a link to `id` reads, whose result is a list
   * (FX6, D15): the formula itself, or the one a row that is one link names.
   */
  items(id: string): FormulaList | null {
    const seen = new Set<string>()
    for (let at = id; !seen.has(at); ) {
      if (this.keeper.isFormula(at)) return this.keeper.itemsFor(this.ctx, at, this)
      seen.add(at)
      const cell = this.cellOf(at)
      if (cell?.kind !== CELL_LINK) return null
      at = cell.target
    }
    return null
  }

  /**
   * The kept list a list result's rows count in (FX6, D20): `key`'s, or with
   * null the one THIS stands in at its first place; and how many of its rows
   * this world reads, the rows above THIS for that one.
   */
  listRead(key: string | null): { list: KeptList | null; upTo: number } {
    if (key === null) return this.listAbove()
    const list = this.listOf(key)
    return { list, upTo: list?.length ?? 0 }
  }

  /** What this evaluation read, the evaluator's own values and clock with it, as the keeper indexes it. */
  readsOf(values: Iterable<string>, clock: boolean): Reads {
    const reads: Reads = { values: new Set([...values, ...this.values]), lists: this.lists, whole: this.whole, clock, holders: this.holders, defs: this.defs }
    return this.placed.size === 0 ? reads : { ...reads, ancestry: { placed: this.placed, tagged: this.tagged, lineage: this.lineage } }
  }

  /** The node above `node` that `by` names, read once an evaluation, what the read walked recorded (#1576, D13). */
  ancestor(node: string, by: FormulaAncestorBy): FormulaAncestor {
    const key = chainKey(node, by)
    const known = this.ancestors.get(key)
    if (known !== undefined) return known
    const read = this.chain(node, by)
    this.placed.add(node)
    for (const id of read.placed) this.placed.add(id)
    for (const id of read.tagged) this.tagged.add(id)
    for (const id of read.lineage) this.lineage.add(id)
    if ('tag' in by) this.lineage.add(by.tag)
    this.ancestors.set(key, read.found)
    return read.found
  }

  /** The chain above `node`, read now. */
  protected chain(node: string, by: FormulaAncestorBy): AncestorRead {
    return readAncestor(this.ctx.db, node, by)
  }

  /** The world begun again for another THIS, what it read let go: a column's rows worked out by one world (FX4 step 7). */
  protected restart(self: string): void {
    this.self = self
    this.values.clear()
    this.holders.clear()
    this.defs.clear()
    this.lists.clear()
    this.whole.clear()
    this.pending = false
    this.slots = null
    this.listed = null
    this.rowCells.clear()
    this.hops.clear()
    this.placed.clear()
    this.tagged.clear()
    this.lineage.clear()
    this.ancestors.clear()
  }

  value(node: FormulaRow): FormulaResult {
    if (typeof node === 'number') {
      const list = this.listed
      return list === null ? TRASHED : this.rowOf(list, node)
    }
    // A formula row of the list just read: its result, read as a row of the list.
    if (this.listed?.formulaRows.has(node) === true && this.keeper.isFormula(node)) return this.resolve(node, { kind: CELL_FORMULA })
    const own = this.rowCells.get(node)
    return own === undefined ? this.direct(node) : this.valueOf(node, own)
  }

  /** Row `i` of a kept list as a formula reads it: its cell from the list's columns, or from its block when they hold no value of it. */
  private rowOf(list: KeptList, i: number): FormulaValue {
    let cell = list.cellAt(i, (id) => this.keeper.isFormula(id))
    if (cell === ASK) {
      let asked = this.askedRows.get(list)
      if (asked === undefined) {
        const read = (rows: readonly number[]) =>
          readCellsAt(
            this.ctx.db,
            list.byBlock,
            rows.map((k) => list.rowids[k] ?? 0),
            this.keeper.decimalMark(),
          )
        this.askedRows.set(list, (asked = new RowsAsked(list.length, (k) => list.asks(k), read)))
      }
      cell = asked.at(i) ?? { kind: CELL_EMPTY }
    }
    return oneValue(this.resolve(i, cell))
  }

  /** A property column's row as a formula reads it, its value read from its value block when the column holds none; null while the row is stale. */
  columnRow(list: KeptList, column: FieldColumn, i: number): FormulaValue | null {
    const got = column.cellAt(i)
    if (got === null) return null
    if (got !== ASK) return this.columnValue(got)
    let asked = this.askedFields.get(column)
    if (asked === undefined) {
      const read = (rows: readonly number[]) => this.keeper.fieldCells(this.ctx, list, column, rows)
      this.askedFields.set(column, (asked = new RowsAsked(column.length, (k) => column.asks(k), read)))
    }
    return this.columnValue(asked.at(i) ?? { cell: { kind: CELL_EMPTY } })
  }

  valueOf(node: string, cell: Cell | null): FormulaResult {
    this.values.add(node)
    return this.resolve(node, cell)
  }

  private direct(node: string): FormulaResult {
    this.values.add(node)
    return this.resolve(node, this.cellOf(node))
  }

  /** A node's own cell. */
  protected cellOf(node: string): Cell | null {
    return this.keeper.cell(this.ctx, node)
  }

  /** A formula's result: a list's summary for one whose result is a list. */
  protected formula(id: string): FormulaResult {
    return this.keeper.resultFor(this.ctx, id, this)
  }

  /** The list of a node's rows the evaluation reads, kept; null for one it refuses. */
  protected listOf(node: string): KeptList | null {
    const list = this.keeper.listFor(this.ctx, node)
    this.lists.add(node)
    return list
  }

  private resolve(node: FormulaRow, cell: Cell | null): FormulaResult {
    if (cell === null) return TRASHED
    switch (cell.kind) {
      case CELL_NUMBER:
        return { kind: 'number', value: cell.num }
      case CELL_EMPTY:
        return EMPTY
      case CELL_VALUE:
        return cell.value
      case CELL_FORMULA:
        return typeof node === 'string' ? this.formula(node) : EMPTY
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

  isFormula(node: FormulaRow): boolean {
    return typeof node === 'string' && this.keeper.isFormula(node)
  }

  rows(node: string): readonly FormulaRow[] | null {
    this.whole.add(node)
    if (this.ownRows && node === this.self && this.keeper.keptList(node) === undefined) return this.rowsNow(node)
    const list = this.listOf(node)
    return list === null ? [] : this.shown(list, list.length)
  }

  /** THIS's rows read now: their ids, and their cells for the values read, kept nowhere; the list recorded among those read. */
  private rowsNow(node: string): readonly FormulaRow[] | null {
    this.lists.add(node)
    this.listed = null
    const rows = this.rowsRead === null ? readRowsNow(this.ctx.db, node, this.keeper.decimalMark()) : this.rowsRead(node)
    if (rows === null) return null
    for (const [id, cell] of rows) this.rowCells.set(id, cell)
    return rows.map(([id]) => id)
  }

  above(node: string): readonly FormulaRow[] {
    const place = firstPlace(this.ctx.db, node)
    if (place === null) return []
    const list = this.listOf(place.parent)
    if (list === null) return []
    const at = list.rowids.indexOf(place.rowid)
    return this.shown(list, Math.max(at, 0)) ?? []
  }

  private shown(list: KeptList, upTo: number): readonly FormulaRow[] | null {
    this.listed = null
    if (list.state === 'reading') {
      this.pending = true
      return []
    }
    if (list.state === 'gone') return null
    this.listed = list
    return list.refs(upTo)
  }

  /** A node's property: a row of the list just read by its index, from the list's column (2.13); any other node by its id (2.9). A built-in column's value by the node (FX6, D16). */
  field(node: FormulaRow, def: string): FormulaValue {
    if (isFormulaBuiltInField(def)) return this.builtIn(node, def)
    if (typeof node === 'string') return this.keeper.fieldOf(this.ctx, node, def, this)
    return this.listed === null ? TRASHED : this.keeper.fieldAt(this.ctx, this.listed, node, def, this)
  }

  /** One node's built-in column, read now: what the read walked is recorded as a read of the nodes above is, so a move works the formula out again. */
  private builtIn(node: FormulaRow, def: string): FormulaValue {
    const list = this.listed
    const id = typeof node === 'string' ? node : list === null ? null : this.keeper.rowBlock(this.ctx, list, node)
    return id === null ? TRASHED : builtInOf(this.ctx, def, id, this)
  }

  /** A built-in column across a kept list's rows before `upTo` (FX6, D23): the list's kept column of it, which holds a formula row's own too; pending while it is filled. */
  private builtInAcross(list: KeptList, upTo: number, def: string): FormulaColumn {
    const column = this.keeper.builtIn(this.ctx, list, def)
    if (column.out || column.stale > 0) {
      this.pending = true
      return sameEverywhere(upTo, EMPTY)
    }
    return new ColumnView(list, column, upTo, this.self, { row: (i) => this.columnRow(list, column, i) ?? EMPTY })
  }

  /**
   * A list's rows at once (FX4 step 7): `of`'s rows, or with null those above
   * THIS in its first place; each row's property `def`, or with null its own
   * value. A values key is a node's values of a property (`ownValues`).
   */
  across(of: string | null, def: string | null): FormulaColumn | null {
    const values = of === null || def !== null ? null : formulaValuesKeyOf(of)
    return values === null ? this.rowsAt(of, def) : this.ownValues(values.holder, values.def)
  }

  /** `across` for a list's rows. */
  private rowsAt(of: string | null, def: string | null): FormulaColumn | null {
    if (of !== null) this.whole.add(of)
    // THIS's own rows, for a cell or a column's row: read when asked, as ids, and kept nowhere.
    if (of !== null && def === null && this.ownRows && of === this.self && this.keeper.keptList(of) === undefined) {
      const own = this.rowsNow(of)
      return own === null ? null : itemsColumn(own.filter((row) => row !== this.self).map((row) => oneValue(this.value(row))))
    }
    const { list, upTo } = of === null ? this.listAbove() : { list: this.listOf(of), upTo: Infinity }
    this.listed = null
    if (list === null) return NO_ROWS
    if (list.state === 'reading') {
      this.pending = true
      return NO_ROWS
    }
    if (list.state === 'gone') return of === null ? NO_ROWS : null
    this.listed = list
    const rows = Math.min(upTo, list.length)
    if (def !== null) return isFormulaBuiltInField(def) ? this.builtInAcross(list, rows, def) : this.keeper.across(this.ctx, list, rows, def, this)
    return new RowsView(list, rows, this.self, {
      // A formula row of the list: its result, read as a row of the list; its own cell once it is a formula no more.
      byId: (id) => oneValue(this.keeper.isFormula(id) ? this.resolve(id, { kind: CELL_FORMULA }) : this.direct(id)),
      row: (i) => this.rowOf(list, i),
    })
  }

  /**
   * Where THIS stands among the rows `across` gives of `of` (FX6, D9, D14):
   * a list keeps a sentence's row and a cell's node, and SIBLINGS and the
   * lists read from the graph leave THIS out whatever it is. A formula's own
   * row is never among them. No statement when the list holds no row whose
   * id hashes as THIS's.
   */
  selfRows(of: string): readonly number[] {
    const list = this.listOf(of)
    return list === null ? [] : this.keeper.rowsBeing(this.ctx, list, this.self)
  }

  /** The list THIS stands in at its first place, and how many of its rows stand above it. */
  private listAbove(): { list: KeptList | null; upTo: number } {
    const place = firstPlace(this.ctx.db, this.self)
    const list = place === null ? null : this.listOf(place.parent)
    return { list, upTo: place === null || list === null ? 0 : Math.max(list.rowids.indexOf(place.rowid), 0) }
  }

  /**
   * Every value of `holder`'s property `def` where a list is taken (backlog
   * #31), read now and kept nowhere; null where its one value stands, which
   * the evaluator then reads as one value is read.
   */
  protected ownValues(holder: string, def: string): FormulaColumn | null {
    const values = this.keeper.fields.values(this.ctx.db, holder, def, this, this.keeper.decimalMark())
    return values === null ? null : itemsColumn(values)
  }

  /** A property column's row's cell as a formula reads it: a formula value's result, a link's target's value, or its own. */
  private columnValue(got: ColumnCell): FormulaValue {
    if (got.formula !== undefined) return oneValue(this.direct(got.formula))
    if (got.cell.kind === CELL_LINK) return oneValue(this.direct(got.cell.target))
    return oneValue(this.resolve(-1, got.cell))
  }

  /** A property's cell, read as a formula's result is: its key is recorded among the values read. */
  cellValue(key: string): FormulaValue {
    this.values.add(key)
    return this.keeper.cellResult(this.ctx, key, this)
  }
}

/**
 * How a column's rows read the lists their formula reads from the graph with
 * THIS (FX6, D22): the kinds of those lists, the keeper's hash their rows are
 * found by, and what makes a column worked out across one the row's own read
 * (`ColumnWork.adopt`).
 */
export interface GraphNow {
  readonly kinds: ReadonlyArray<FormulaSource['kind']>
  readonly hash: RowHash
  adopt(list: KeptList, def: string, row: RowEvaluating): void
}

/**
 * One row of a list a property's formula is worked out for (FX4 2.13): THIS
 * is the row's node, and its properties are read from the list's columns at
 * the row, so a plain formula costs no statement a row. A built-in column of
 * THIS is read by the node, its walk recorded with the row's reads.
 *
 * A list the formula reads from the graph with THIS is read when asked, as
 * THIS's own rows are, and kept nowhere (FX6, D22). Nothing tells the keeper
 * when such a list changes, so the row records what a change set's names
 * don't reach: a formula row of the list, the target of a row that is one
 * link, what a property set by a formula read across it, the nodes the walks
 * to the rows' days passed. The rest a change set reaches by its names
 * (`ColumnWork.graphStale`).
 */
export class RowEvaluating extends Evaluating {
  /** The lists the formula reads from the graph with THIS; null for a formula that reads none, and for a row of a list read that way. */
  graph: GraphNow | null = null
  /** Those read for this row, by their sources' keys. */
  private readonly graphLists = new Map<string, KeptList>()
  /** Whether a column worked out for this row alone read the clock. */
  clock = false
  /** The properties the row's node holds several values of, by `holder + ' ' + def`, read with its batch's holders: any other gives its one value with no statement. */
  several: ReadonlySet<string> = new Set()

  constructor(
    keeper: KeeperReads,
    ctx: Ctx,
    self: string,
    today: string,
    private row: { readonly list: KeptList; readonly i: number },
  ) {
    super(keeper, ctx, self, today)
    this.ownRows = true
  }

  /** The world moved to another row of its list: no world made a row, so a million rows make no million worlds. */
  moveTo(self: string, i: number): void {
    this.restart(self)
    this.graphLists.clear()
    this.clock = false
    this.row = { list: this.row.list, i }
  }

  override field(node: FormulaRow, def: string): FormulaValue {
    if (node !== this.self || isFormulaBuiltInField(def)) return super.field(node, def)
    return this.keeper.fieldAt(this.ctx, this.row.list, this.row.i, def, this)
  }

  /** THIS's values of a property, read only when its batch's read found several (backlog #31); another node's as any world reads them. */
  protected override ownValues(holder: string, def: string): FormulaColumn | null {
    return holder === this.self && !this.several.has(`${holder} ${def}`) ? null : super.ownValues(holder, def)
  }

  /** A formula's result, its id among the values read: a formula row of a list read now is in no kept list that would say it changed. */
  protected override formula(id: string): FormulaResult {
    this.values.add(id)
    return super.formula(id)
  }

  /**
   * The list of a source that names THIS, of a kind the formula reads with
   * it: read now, once for the row, under a key no kept list has, so a column
   * across it shares no entry with a kept list's. Undefined for any other list.
   */
  private graphList(key: string): KeptList | undefined {
    const graph = this.graph
    if (graph === null) return undefined
    const known = this.graphLists.get(key)
    if (known !== undefined) return known
    const source = formulaSourceOf(key)
    if (source?.of !== this.self || !graph.kinds.includes(source.kind)) return undefined
    const list = new KeptList(`now:${key}`)
    list.graph = true
    list.now = true
    list.set(readGraphColumns(this.ctx.db, key, this.keeper.decimalMark(), graph.hash).columns)
    this.graphLists.set(key, list)
    return list
  }

  protected override listOf(node: string): KeptList | null {
    return this.graphList(node) ?? super.listOf(node)
  }

  /**
   * A list read now, or a property across it: a stored property in one
   * statement for the list, a property set by a formula worked out for every
   * row here, `@day` in one statement. What the columns read is this row's
   * read, and the list is among no lists read: no keeper keeps it.
   */
  override across(of: string | null, def: string | null): FormulaColumn | null {
    const list = of === null ? undefined : this.graphList(of)
    const graph = this.graph
    if (of === null || list === undefined || graph === null) return super.across(of, def)
    if (def !== null && isFormulaBuiltInField(def)) return this.builtInNow(list, def, graph.hash)
    const column = super.across(of, def)
    this.whole.delete(of)
    if (def !== null) graph.adopt(list, def, this)
    return column
  }

  /** A built-in column across a list read now: every row in one statement, once for the row, the nodes the walks passed recorded as this row's reads. */
  private builtInNow(list: KeptList, def: string, hash: RowHash): FormulaColumn | null {
    if (list.state !== 'ready') return null
    this.listed = list
    let column = list.columns.get(def)
    if (column === undefined) {
      list.columns.set(def, (column = new FieldColumn(def, true, list.length)))
      fillBuiltIn(this.ctx.db, list, column, column.staleRows(), { hash, record: this })
    }
    const filled = column
    return new ColumnView(list, filled, list.length, this.self, { row: (i) => this.columnRow(list, filled, i) ?? EMPTY })
  }

  /** The chains the batch read for its rows ahead (#1576, step 3), by `chainKey`. */
  chains: ReadonlyMap<string, AncestorRead> | null = null

  protected override chain(node: string, by: FormulaAncestorBy): AncestorRead {
    return this.chains?.get(chainKey(node, by)) ?? super.chain(node, by)
  }
}

/** A chain read's key: the node, and the count or the tag. */
export function chainKey(node: string, by: FormulaAncestorBy): string {
  return 'tag' in by ? `${node} #${by.tag}` : `${node} ${String(by.levels)}`
}

/** What one preview read, for it alone (FX3, docs/plans/fx3-picking-and-pointing.md 2.4). */
export interface Transient {
  readonly options: FormulaOptions
  readonly hash: RowHash
  /** The nodes read, null for one gone. */
  readonly nodes: Map<string, NodeRead | null>
  readonly lists: Map<string, KeptList>
  /** A search node's results, read for the preview. */
  readonly searched: Map<string, readonly string[]>
  /** The formula previewed and every formula reading it: read by the body, a cycle. */
  readonly loops: ReadonlySet<string>
  /** The cells being worked out for the preview, innermost last: met again, a cycle (FX4). */
  readonly cells: Set<string>
  /** Whether the formulas read that wait for a pause give the values they keep: a picker's list. Any other read has them worked out first (#1713). */
  readonly kept: boolean
}

/**
 * A body worked out as if it were a formula's, keeping nothing: a node's cell
 * the keeper holds, or read here; a formula's result as the keeper holds it;
 * a kept list up to 100,000 rows, or a list read for the preview alone up to
 * 5,000; past either, too long.
 */
export class Previewing extends Evaluating {
  tooLong = false
  /** Search nodes whose results the body reads and the preview holds none of. */
  readonly wanted: Set<string>
  /** The built-in columns read for the preview alone, each whole in one statement, by their list and id. */
  private readonly builtIns = new Map<KeptList, Map<string, FieldColumn>>()
  private readonly t: Transient
  /** The preview whose body links the list this one works out (FX6, D15): too long, and wanting the results, with it. */
  private readonly from: Previewing | null

  /** `of`: what the preview read so far, or the preview this one works a linked list out for, which shares it. */
  constructor(keeper: KeeperReads, ctx: Ctx, self: string, today: string, of: Transient | Previewing) {
    const from = of instanceof Previewing ? of : null
    super(keeper, ctx, self, today, from)
    this.from = from
    this.t = of instanceof Previewing ? of.t : of
    this.wanted = from?.wanted ?? new Set()
  }

  override inner(self: string): Evaluating {
    return new Previewing(this.keeper, this.ctx, self, this.today, this)
  }

  /** A linked list's items, worked out for the preview alone: one met again on its way is a cycle. */
  override items(id: string): FormulaList | null {
    if (this.t.cells.has(id)) return null
    this.t.cells.add(id)
    try {
      return super.items(id)
    } finally {
      this.t.cells.delete(id)
    }
  }

  private node(id: string): NodeRead | null {
    if (!this.t.nodes.has(id)) for (const [read, node] of readNodes(this.ctx.db, [id], this.t.options.decimalMark)) this.t.nodes.set(read, node)
    return this.t.nodes.get(id) ?? null
  }

  protected override cellOf(id: string): Cell | null {
    const kept = this.keeper.keptCell(id)
    return kept === undefined ? (this.node(id)?.cell ?? null) : kept
  }

  private factOf(id: string): KeptFormula | undefined {
    return this.t.kept ? this.keeper.fact(id) : this.keeper.factNow(id)
  }

  protected override formula(id: string): FormulaResult {
    if (this.t.loops.has(id)) return CYCLE
    const fact = this.factOf(id)
    if (fact === undefined) return EMPTY
    if ('pending' in fact) {
      this.pending = true
      return EMPTY
    }
    return fact.value
  }

  protected override listOf(id: string): KeptList | null {
    const kept = this.keeper.keptList(id)
    if (kept !== undefined) return kept.state === 'ready' && kept.length > PREVIEW_KEPT ? this.refuse() : kept
    return this.t.lists.get(id) ?? (isFormulaSourceKey(id) ? this.graphList(id) : this.readList(id))
  }

  /** A node's rows, a search node's results or a tag's carriers, read for the preview alone; past 5,000, too long. */
  private readList(id: string): KeptList | null {
    const node = this.node(id)
    const list = new KeptList(id)
    if (node?.kind === 'search') {
      const ids = this.t.searched.get(id)
      if (ids === undefined) this.wanted.add(id)
      else if (ids.length > PREVIEW_READ) return this.refuse()
      else list.set(readSearchColumns(this.ctx.db, ids, this.t.options.decimalMark, this.t.hash))
    } else if (node !== null && node.rows > PREVIEW_READ) return this.refuse()
    else if (node !== null && !this.readTag(list)) list.set(readListColumns(this.ctx.db, id, this.t.options.decimalMark, this.t.hash))
    else if (node === null) list.set(null)
    this.t.lists.set(id, list)
    return list
  }

  /** A list read from the graph for the preview alone (FX6, D13), by its source's key; past 5,000 nodes, too long. */
  private graphList(key: string): KeptList | null {
    const read = readGraphUpTo(this.ctx.db, key, this.t.options.decimalMark, this.t.hash, PREVIEW_READ)
    if (read === null) return this.refuse()
    const list = new KeptList(key)
    list.graph = true
    list.set(read.columns)
    this.t.lists.set(key, list)
    return list
  }

  /**
   * A row's property: from the kept list's column where it is read, else by
   * the row's block, keeping nothing; past 5,000 rows, too long. A built-in
   * column the list keeps none of is read whole for the preview, in one
   * statement.
   */
  override field(node: FormulaRow, def: string): FormulaValue {
    const list = this.listed
    if (typeof node === 'string' || list === null) return super.field(node, def)
    const column = list.columns.get(def)
    const got = column === undefined || column.out ? null : this.columnRow(list, column, node)
    if (got !== null) return got
    if (list.length > PREVIEW_READ) {
      this.refuse()
      return EMPTY
    }
    if (isFormulaBuiltInField(def)) return this.columnRow(list, this.builtInFor(list, def), node) ?? EMPTY
    const owner = this.keeper.rowBlock(this.ctx, list, node)
    return owner === null ? TRASHED : this.keeper.fieldOf(this.ctx, owner, def, this)
  }

  /** A list's built-in column for this preview: every row read once, kept nowhere. */
  private builtInFor(list: KeptList, def: string): FieldColumn {
    let columns = this.builtIns.get(list)
    if (columns === undefined) this.builtIns.set(list, (columns = new Map<string, FieldColumn>()))
    let column = columns.get(def)
    if (column === undefined) {
      columns.set(def, (column = new FieldColumn(def, true, list.length)))
      fillBuiltIn(this.ctx.db, list, column, column.staleRows(), { hash: this.t.hash })
    }
    return column
  }

  /** A property across a list, a row at a time, as a preview reads its rows; a list's own rows at once, by their kinds. */
  override across(of: string | null, def: string | null): FormulaColumn | null {
    if (def === null) return super.across(of, null)
    const rows = of === null ? this.above(this.self) : this.rows(of)
    if (rows === null) return null
    return itemsColumn(rows.filter((row) => row !== this.self).map((row) => this.field(row, def)))
  }

  /** A cell: the kept one's value, or worked out for the preview alone, a cell met again on its way a cycle. */
  override cellValue(key: string): FormulaValue {
    if (this.t.loops.has(key) || this.t.cells.has(key)) return CYCLE
    const fact = this.factOf(key)
    if (fact !== undefined && !('pending' in fact)) return oneValue(fact.value)
    const parsed = this.keeper.columnOf(this.ctx, key)
    const holder = cellKeyParts(key)?.holder
    if (parsed === null || holder === undefined) return EMPTY
    this.t.cells.add(key)
    try {
      const inner = new Previewing(this.keeper, this.ctx, holder, this.today, this.t)
      // THIS's slots read with the outer world's, for a batch's cells (FX4 2.16): none read one by one and kept.
      if (holder === this.self) inner.slots = this.slots
      const { value } = evaluateFormula(parsed, inner, this.t.options)
      this.pending ||= inner.pending
      this.tooLong ||= inner.tooLong
      for (const node of inner.wanted) this.wanted.add(node)
      return oneValue(value)
    } finally {
      this.t.cells.delete(key)
    }
  }

  /**
   * A tag's carriers, as the keeper's own read of a tag (backlog #1567): a
   * link to a tag stands for them, never for the tag block's rows. False for
   * a node that is no tag; past 5,000 carriers, too long.
   */
  private readTag(list: KeptList): boolean {
    const kind = listKindOf(this.ctx.db, list.node)
    if (kind.kind !== 'tag') return false
    if (kind.carriers > PREVIEW_READ) {
      this.refuse()
      return true
    }
    const read = readTagColumns(this.ctx.db, list.node, this.t.options.decimalMark, this.t.hash)
    list.tag = lineageOf(read)
    list.set(read.columns)
    return true
  }

  private refuse(): null {
    this.tooLong = true
    this.from?.refuse()
    return null
  }
}

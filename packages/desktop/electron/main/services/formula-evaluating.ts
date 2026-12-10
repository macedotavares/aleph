// One formula's evaluation over the keeper's lists and cells (FX2,
// docs/plans/fx2-formula-rows.md 2.4), and a preview's, which keeps nothing
// (FX3, docs/plans/fx3-picking-and-pointing.md 2.4). `formula-kept.ts` holds
// the keeper these read through `KeeperReads`.

import {
  FORMULA_ERRORS,
  cellKeyParts,
  evaluateFormula,
  type FormulaColumn,
  type FormulaOptions,
  type FormulaRow,
  type FormulaValue,
  type FormulaWorld,
  type KeptFormula,
  type ParsedFormula,
} from '@aleph/shared'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, CELL_VALUE, type Cell } from './formula-cells.js'
import { KeptList, type RowHash } from './formula-columns.js'
import type { FieldWorld, Slot } from './formula-fields.js'
import { itemsColumn, sameEverywhere } from './formula-column-view.js'
import { firstPlace, readListColumns, readNodes, readRowsNow, readSearchColumns, type NodeRead } from './formula-world.js'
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
  /** A formula's result for a world reading it: pending travels by `world.pending`. */
  resultFor(ctx: Ctx, id: string, world: { pending: boolean }): FormulaValue
  /** The list of a node's rows, kept, read now when no formula read it yet. */
  listFor(ctx: Ctx, node: string): KeptList
  isFormula(node: string): boolean
  fact(id: string): KeptFormula | undefined
  /** The workspace's decimal mark. */
  decimalMark(): '.' | ','
  /** A node's cell as the keeper holds it, read nowhere; undefined for one it doesn't hold. */
  keptCell(node: string): Cell | null | undefined
  /** The list of a node's rows the keeper keeps, read nowhere. */
  keptList(node: string): KeptList | undefined
  /** A node's property as a formula reads it (FX4 2.9), recorded on `world`. */
  fieldOf(ctx: Ctx, owner: string, def: string, world: FieldWorld): FormulaValue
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
}

const NO_ROWS = sameEverywhere(0, EMPTY)

/** One evaluation's world: FX1's door to the keeper's lists and cells, recording what it read beyond the evaluator's own. */
export class Evaluating implements FormulaWorld, FieldWorld {
  readonly values = new Set<string>()
  /** The nodes whose properties it read, and the definitions (FX4). */
  readonly holders = new Set<string>()
  readonly defs = new Set<string>()
  readonly lists = new Set<string>()
  /** The lists read whole: the others were read up to the formula's place (ABOVE). */
  readonly whole = new Set<string>()
  pending = false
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

  constructor(
    protected readonly keeper: KeeperReads,
    protected readonly ctx: Ctx,
    public self: string,
    readonly today: string,
  ) {}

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
  }

  value(node: FormulaRow): FormulaValue {
    if (typeof node === 'number') {
      const list = this.listed
      return list === null
        ? TRASHED
        : this.resolve(
            node,
            list.cellAt(node, (id) => this.keeper.isFormula(id)),
          )
    }
    // A formula row of the list just read: its result, read as a row of the list.
    if (this.listed?.formulaRows.has(node) === true && this.keeper.isFormula(node)) return this.resolve(node, { kind: CELL_FORMULA })
    const own = this.rowCells.get(node)
    return own === undefined ? this.direct(node) : this.valueOf(node, own)
  }

  valueOf(node: string, cell: Cell | null): FormulaValue {
    this.values.add(node)
    return this.resolve(node, cell)
  }

  private direct(node: string): FormulaValue {
    this.values.add(node)
    return this.resolve(node, this.cellOf(node))
  }

  /** A node's own cell. */
  protected cellOf(node: string): Cell | null {
    return this.keeper.cell(this.ctx, node)
  }

  /** A formula's result. */
  protected formula(id: string): FormulaValue {
    return this.keeper.resultFor(this.ctx, id, this)
  }

  /** The list of a node's rows the evaluation reads, kept; null for one it refuses. */
  protected listOf(node: string): KeptList | null {
    const list = this.keeper.listFor(this.ctx, node)
    this.lists.add(node)
    return list
  }

  private resolve(node: FormulaRow, cell: Cell | null): FormulaValue {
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

  /** A node's property: a row of the list just read by its index, from the list's column (2.13); any other node by its id (2.9). */
  field(node: FormulaRow, def: string): FormulaValue {
    if (typeof node === 'string') return this.keeper.fieldOf(this.ctx, node, def, this)
    return this.listed === null ? TRASHED : this.keeper.fieldAt(this.ctx, this.listed, node, def, this)
  }

  /** A property across a list's rows at once (FX4 step 7): `of`'s rows, or with null those above THIS in its first place. */
  across(of: string | null, def: string): FormulaColumn | null {
    let list: KeptList | null
    let upTo: number
    if (of !== null) {
      this.whole.add(of)
      list = this.listOf(of)
      upTo = list?.length ?? 0
    } else {
      const place = firstPlace(this.ctx.db, this.self)
      list = place === null ? null : this.listOf(place.parent)
      upTo = place === null || list === null ? 0 : Math.max(list.rowids.indexOf(place.rowid), 0)
    }
    this.listed = null
    if (list === null) return NO_ROWS
    if (list.state === 'reading') {
      this.pending = true
      return NO_ROWS
    }
    if (list.state === 'gone') return of === null ? NO_ROWS : null
    this.listed = list
    return this.keeper.across(this.ctx, list, upTo, def, this)
  }

  /** A property column's row as a formula reads it: a formula value's result, a link's target's value, or its own. */
  columnValue(got: { cell: Cell; formula?: string }): FormulaValue {
    if (got.formula !== undefined) return this.direct(got.formula)
    if (got.cell.kind === CELL_LINK) return this.direct(got.cell.target)
    return this.resolve(-1, got.cell)
  }

  /** A property's cell, read as a formula's result is: its key is recorded among the values read. */
  cellValue(key: string): FormulaValue {
    this.values.add(key)
    return this.keeper.cellResult(this.ctx, key, this)
  }
}

/**
 * One row of a list a property's formula is worked out for (FX4 2.13): THIS
 * is the row's node, and its properties are read from the list's columns at
 * the row, so a plain formula costs no statement a row.
 */
export class RowEvaluating extends Evaluating {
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
    this.row = { list: this.row.list, i }
  }

  override field(node: FormulaRow, def: string): FormulaValue {
    return node === this.self ? this.keeper.fieldAt(this.ctx, this.row.list, this.row.i, def, this) : super.field(node, def)
  }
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
  readonly wanted = new Set<string>()

  constructor(
    keeper: KeeperReads,
    ctx: Ctx,
    self: string,
    today: string,
    private readonly t: Transient,
  ) {
    super(keeper, ctx, self, today)
  }

  private node(id: string): NodeRead | null {
    if (!this.t.nodes.has(id)) for (const [read, node] of readNodes(this.ctx.db, [id], this.t.options.decimalMark)) this.t.nodes.set(read, node)
    return this.t.nodes.get(id) ?? null
  }

  protected override cellOf(id: string): Cell | null {
    const kept = this.keeper.keptCell(id)
    return kept === undefined ? (this.node(id)?.cell ?? null) : kept
  }

  protected override formula(id: string): FormulaValue {
    if (this.t.loops.has(id)) return CYCLE
    const fact = this.keeper.fact(id)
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
    const held = this.t.lists.get(id)
    if (held !== undefined) return held
    const node = this.node(id)
    const list = new KeptList(id)
    if (node?.kind === 'search') {
      const ids = this.t.searched.get(id)
      if (ids === undefined) this.wanted.add(id)
      else if (ids.length > PREVIEW_READ) return this.refuse()
      else list.set(readSearchColumns(this.ctx.db, ids, this.t.options.decimalMark, this.t.hash))
    } else if (node !== null && node.rows > PREVIEW_READ) return this.refuse()
    else list.set(node === null ? null : readListColumns(this.ctx.db, id, this.t.options.decimalMark, this.t.hash))
    this.t.lists.set(id, list)
    return list
  }

  /** A row's property: from the kept list's column where it is read, else by the row's block, keeping nothing; past 5,000 rows, too long. */
  override field(node: FormulaRow, def: string): FormulaValue {
    const list = this.listed
    if (typeof node === 'string' || list === null) return super.field(node, def)
    const column = list.columns.get(def)
    const got = column === undefined || column.out ? null : column.cellAt(node)
    if (got !== null) return this.columnValue(got)
    if (list.length > PREVIEW_READ) {
      this.refuse()
      return EMPTY
    }
    const owner = this.keeper.rowBlock(this.ctx, list, node)
    return owner === null ? TRASHED : this.keeper.fieldOf(this.ctx, owner, def, this)
  }

  /** A property across a list, a row at a time, as a preview reads its rows. */
  override across(of: string | null, def: string): FormulaColumn | null {
    const rows = of === null ? this.above(this.self) : this.rows(of)
    if (rows === null) return null
    return itemsColumn(rows.filter((row) => row !== this.self).map((row) => this.field(row, def)))
  }

  /** A cell: the kept one's value, or worked out for the preview alone, a cell met again on its way a cycle. */
  override cellValue(key: string): FormulaValue {
    if (this.t.loops.has(key) || this.t.cells.has(key)) return CYCLE
    const fact = this.keeper.fact(key)
    if (fact !== undefined && !('pending' in fact)) return fact.value
    const parsed = this.keeper.columnOf(this.ctx, key)
    const holder = cellKeyParts(key)?.holder
    if (parsed === null || holder === undefined) return EMPTY
    this.t.cells.add(key)
    try {
      const inner = new Previewing(this.keeper, this.ctx, holder, this.today, this.t)
      const { value } = evaluateFormula(parsed, inner, this.t.options)
      this.pending ||= inner.pending
      this.tooLong ||= inner.tooLong
      for (const node of inner.wanted) this.wanted.add(node)
      return value
    } finally {
      this.t.cells.delete(key)
    }
  }

  private refuse(): null {
    this.tooLong = true
    return null
  }
}

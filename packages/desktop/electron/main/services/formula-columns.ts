// A list a formula reads, kept as columns that hold no id strings (FX2,
// docs/plans/fx2-formula-rows.md 2.4 as built). A million rows read cost 25
// bytes each: a row's identity (its placement's rowid, or its block's for a
// search node's results), its cell's kind and number, a 32-bit hash of its
// block's id, and its place in the list's rows sorted by that hash. Only a
// formula row keeps its id (the evaluator leaves the formula's own row out by
// it), and only a row whose cell is no number keeps its value.
//
// A change set names blocks by id: the hash finds the rows that may be it in
// a binary search, and the read that fetches their cells confirms each by its
// identity (`formula-world.ts`'s `readCells` with the placements), so two ids
// sharing a hash never give a row the other's value. `formula-kept.ts` keeps
// the lists; `formula-world.ts` reads them.
//
// A list keeps a column for each property read across its rows (FX4,
// docs/plans/fx4-formulas-in-fields.md 2.13, `FieldColumn`): a stored
// property's row is its value's cell and its value block's hash (17 bytes), a
// computed one's its cell alone (9 bytes). A row stale is read or worked out
// again when a formula next reads it (`formula-field-columns.ts`).

import { approxAdd, type FormulaNumbers, type FormulaRow, type FormulaValue } from '@aleph/shared'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, CELL_VALUE, type Cell } from './formula-cells.js'

/** A block id's 32-bit hash (FNV-1a over its UTF-16 code units). */
export function rowHash(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h | 0
}

/** How the keeper hashes a block's id: `rowHash`, or a weaker one a test sets to make collisions. */
export type RowHash = (id: string) => number

/**
 * A list's rows as a read gives them, in the list's order, sent between
 * threads: each row's identity, cell kind, number and id hash, the rows
 * sorted by hash, and the ids of its formula rows and the values of its rows
 * whose cell is no number, by row.
 */
export interface ListColumns {
  rowids: Float64Array
  kinds: Uint8Array
  nums: Float64Array
  hashes: Int32Array
  order: Int32Array
  formulas: Array<[number, string]>
  own: OwnValues
}

/** The values of a read's rows whose cell is no number, in row order: each one's row (`at`) beside it, two arrays and no pair a row. */
export interface OwnValues {
  at: number[]
  values: Array<FormulaValue | string>
}

/** The value a read holds for row `i`, found by a binary search of its rows. */
export function ownValueAt(own: OwnValues, i: number): FormulaValue | string | undefined {
  let lo = 0
  let hi = own.at.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const at = own.at[mid] ?? 0
    if (at === i) return own.values[mid]
    if (at < i) lo = mid + 1
    else hi = mid - 1
  }
  return undefined
}

/** Rows gathered one at a time, then made columns. */
export class ColumnsBuilder {
  private readonly rowids: number[] = []
  private readonly kinds: number[] = []
  private readonly nums: number[] = []
  private readonly hashes: number[] = []
  private readonly formulas: Array<[number, string]> = []
  private readonly own: OwnValues = { at: [], values: [] }

  constructor(private readonly hash: RowHash) {}

  push(id: string, rowid: number, cell: Cell): void {
    const i = this.rowids.length
    this.rowids.push(rowid)
    this.kinds.push(cell.kind)
    this.nums.push(cell.kind === CELL_NUMBER ? cell.num : 0)
    this.hashes.push(this.hash(id))
    if (cell.kind === CELL_FORMULA) this.formulas.push([i, id])
    else if (cell.kind === CELL_VALUE || cell.kind === CELL_LINK) {
      this.own.at.push(i)
      this.own.values.push(cell.kind === CELL_VALUE ? cell.value : cell.target)
    }
  }

  done(): ListColumns {
    const hashes = Int32Array.from(this.hashes)
    return {
      rowids: Float64Array.from(this.rowids),
      kinds: Uint8Array.from(this.kinds),
      nums: Float64Array.from(this.nums),
      hashes,
      order: hashOrder(hashes),
      formulas: this.formulas,
      own: this.own,
    }
  }
}

const SLOT_BITS = 2 ** 21

/** The rows' indexes sorted by hash, then by index: one numeric sort of packed keys while the list is under two million rows. */
export function hashOrder(hashes: Int32Array): Int32Array {
  const n = hashes.length
  if (n >= SLOT_BITS) {
    return Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => (hashes[a] ?? 0) - (hashes[b] ?? 0) || a - b)
  }
  // (hash + 2^31) · 2^21 + index stays under 2^53: exact in a double.
  const keys = new Float64Array(n)
  for (let i = 0; i < n; i++) keys[i] = ((hashes[i] ?? 0) + 2 ** 31) * SLOT_BITS + i
  keys.sort()
  const order = new Int32Array(n)
  for (let k = 0; k < n; k++) order[k] = (keys[k] ?? 0) % SLOT_BITS
  return order
}

/** Rows in hash order (`sorted`) merged with rows in any order (`fresh`), in one walk: the merged hash order. */
function mergeByHash(hashes: Int32Array, sorted: readonly number[], fresh: number[]): Int32Array {
  const key = (i: number) => hashes[i] ?? 0
  fresh.sort((a, b) => key(a) - key(b) || a - b)
  const out = new Int32Array(sorted.length + fresh.length)
  let a = 0
  let b = 0
  for (let k = 0; k < out.length; k++) {
    const x = sorted[a]
    const y = fresh[b]
    const takeOld = y === undefined || (x !== undefined && (key(x) < key(y) || (key(x) === key(y) && x < y)))
    out[k] = takeOld ? (x ?? 0) : y
    if (takeOld) a++
    else b++
  }
  return out
}

/** The rows whose hash is `hash`, found by a binary search on `order`, the rows sorted by hash. */
function rowsWithHash(hashes: Int32Array, order: Int32Array, hash: number): number[] {
  let lo = 0
  let hi = order.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((hashes[order[mid] ?? 0] ?? 0) < hash) lo = mid + 1
    else hi = mid
  }
  const out: number[] = []
  for (let k = lo; k < order.length; k++) {
    const i = order[k] ?? 0
    if (hashes[i] !== hash) break
    out.push(i)
  }
  return out
}

/** The numbers of a column's rows before `upTo` read from its arrays, in order; null when a row is anything but a number or empty. */
function numbersOf(kinds: Uint8Array, nums: Float64Array, upTo: number): FormulaNumbers | null {
  let sum = 0
  let count = 0
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < upTo; i++) {
    const kind = kinds[i]
    if (kind === CELL_EMPTY) continue
    if (kind !== CELL_NUMBER) return null
    const n = nums[i] ?? 0
    sum = approxAdd(sum, n)
    count++
    if (n < min) min = n
    if (n > max) max = n
  }
  return count === 0 ? { count, sum: 0, min: 0, max: 0 } : { count, sum, min, max }
}

/** The largest whole number a kept sum holds: below it, adding and taking away whole numbers is exact, as LibreOffice's tolerance leaves them (2^47). */
const WHOLE_LIMIT = 2 ** 47

/** Whether a kept sum can take `n`: a whole number, small enough to stay exact. */
function wholeFits(n: number, sum: number): boolean {
  return Number.isInteger(n) && Math.abs(n) < WHOLE_LIMIT && Math.abs(sum + n) < WHOLE_LIMIT
}

/** A whole column's numbers, kept (FX4 step 7): its rows not stale, while each is a whole number or empty. */
export interface KeptNumbers {
  sum: number
  count: number
  min: number
  max: number
  /** Whether min and max still hold: a row taken away that held one leaves them to be read again. */
  extremes: boolean
}

/** A row of a property column to read or work out again. */
export const CELL_STALE = 255

/** The numbers of rows read, kept as a column keeps them (FX4 step 7): null when a row is anything but a whole number that fits, or empty. */
export function keptNumbersOf(kinds: Uint8Array, nums: Float64Array): KeptNumbers | null {
  const kept: KeptNumbers = { sum: 0, count: 0, min: 0, max: 0, extremes: true }
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] === CELL_EMPTY) continue
    const n = nums[i] ?? 0
    if (kinds[i] !== CELL_NUMBER || !wholeFits(n, kept.sum)) return null
    kept.min = kept.count === 0 ? n : Math.min(kept.min, n)
    kept.max = kept.count === 0 ? n : Math.max(kept.max, n)
    kept.sum += n
    kept.count++
  }
  return kept
}

/**
 * A property read across a kept list's rows (FX4 2.13), row for row with the
 * list: each row's cell kind and number, the value or the link's target of a
 * row whose cell is no number, a formula value's id; for a stored property,
 * its value block's hash and the rows sorted by it, so a change set naming
 * the value block finds its rows with no statement.
 */
export class FieldColumn {
  kinds: Uint8Array
  nums: Float64Array
  hashes: Int32Array
  order: Int32Array
  readonly own = new Map<number, FormulaValue | string>()
  readonly formulaAt = new Map<number, string>()
  /** How many rows are stale. */
  stale: number
  /** A read or a build is out: its readers are pending. */
  out = false
  /** Rows whose hash changed since `order` was made: put back in their place when it is next read. */
  private readonly moved = new Set<number>()
  /** No row before this one is stale: where `staleRows` starts looking. */
  private firstStale = 0
  /** The whole column's numbers, kept as rows change, by the change alone; null once a row is no whole number. */
  private kept: KeptNumbers | null = null
  /** The whole column's numbers read while it holds a row that is no whole number, until a row changes; undefined when not read. */
  private summed: FormulaNumbers | null | undefined = undefined

  /** Every row stale, and its other arrays made only when a row is first set (`ready`): a column read whole takes the read's (FX4 step 7). */
  constructor(
    readonly def: string,
    readonly computed: boolean,
    n: number,
  ) {
    this.kinds = new Uint8Array(n).fill(CELL_STALE)
    this.nums = new Float64Array(0)
    this.hashes = new Int32Array(0)
    this.order = new Int32Array(0)
    this.stale = n
    this.firstStale = 0
    // No row set yet: the numbers of none, each row added as it is set, so a column worked out whole has its numbers when it ends.
    this.kept = { sum: 0, count: 0, min: 0, max: 0, extremes: true }
  }

  /** The numbers, hashes and hash order made for every row, once a row is set one at a time. */
  private ready(): void {
    const n = this.kinds.length
    if (this.nums.length === n) return
    this.nums = new Float64Array(n)
    if (this.computed) return
    this.hashes = new Int32Array(n)
    this.order = new Int32Array(n)
    for (let i = 0; i < n; i++) this.order[i] = i
  }

  get length(): number {
    return this.kinds.length
  }

  /** Row `i`'s cell, a formula value's id with it; null while it is stale. */
  cellAt(i: number): { cell: Cell; formula?: string } | null {
    switch (this.kinds[i]) {
      case CELL_NUMBER:
        return { cell: { kind: CELL_NUMBER, num: this.nums[i] ?? 0 } }
      case CELL_FORMULA: {
        const formula = this.formulaAt.get(i)
        return formula === undefined ? { cell: { kind: CELL_EMPTY } } : { cell: { kind: CELL_FORMULA }, formula }
      }
      case CELL_LINK: {
        const target = this.own.get(i)
        return { cell: typeof target === 'string' ? { kind: CELL_LINK, target } : { kind: CELL_EMPTY } }
      }
      case CELL_VALUE: {
        const v = this.own.get(i)
        return { cell: v === undefined || typeof v === 'string' ? { kind: CELL_EMPTY } : { kind: CELL_VALUE, value: v } }
      }
      case CELL_STALE:
        return null
      default:
        return { cell: { kind: CELL_EMPTY } }
    }
  }

  /** The numbers of its rows before `upTo`, in order, for the aggregates; null when a row is anything but a number or empty, or stale. */
  numbersUpTo(upTo: number): FormulaNumbers | null {
    if (upTo < this.length) return numbersOf(this.kinds, this.nums, upTo)
    if (this.stale > 0) return null
    const kept = this.kept
    if (kept?.extremes === true) return kept
    if (kept !== null) {
      const read = numbersOf(this.kinds, this.nums, this.length)
      if (read === null) return null
      // A row that held the least or the greatest was taken away: they are read again, the sum and count kept.
      kept.min = read.min
      kept.max = read.max
      kept.extremes = true
      return kept
    }
    if (this.summed !== undefined) return this.summed
    const read = numbersOf(this.kinds, this.nums, this.length)
    this.kept = read !== null && this.wholeNumbers() ? { ...read, extremes: true } : null
    // Read once while a row is no whole number: kept until a row changes.
    if (this.kept === null) this.summed = read
    return read
  }

  /** Whether every number of the column is whole and small enough for its sum to be kept exactly. */
  private wholeNumbers(): boolean {
    let sum = 0
    for (let i = 0; i < this.length; i++) {
      if (this.kinds[i] !== CELL_NUMBER) continue
      const n = this.nums[i] ?? 0
      if (!wholeFits(n, sum)) return false
      sum += n
    }
    return true
  }

  /** Row `i`'s number taken out of the kept numbers, as it goes stale or is set again. */
  private keptLess(i: number): void {
    const kept = this.kept
    if (kept === null || this.kinds[i] !== CELL_NUMBER) return
    const n = this.nums[i] ?? 0
    kept.sum -= n
    kept.count--
    if (n === kept.min || n === kept.max) kept.extremes = false
  }

  /** Row `i`'s new cell added into the kept numbers: a number by its value alone, anything else lets them go. */
  private keptMore(cell: Cell): void {
    const kept = this.kept
    if (kept === null || cell.kind === CELL_EMPTY) return
    if (cell.kind !== CELL_NUMBER || !wholeFits(cell.num, kept.sum)) {
      this.kept = null
      return
    }
    kept.sum += cell.num
    kept.count++
    if (kept.count === 1) {
      kept.min = kept.max = cell.num
      kept.extremes = true
    } else if (kept.extremes) {
      kept.min = Math.min(kept.min, cell.num)
      kept.max = Math.max(kept.max, cell.num)
    }
  }

  /** Row `i` set: its cell, a formula value's id for a formula, its value block's hash for a stored property. */
  set(i: number, cell: Cell, formula: string | null, hash: number): void {
    this.ready()
    this.summed = undefined
    if (this.kinds[i] === CELL_STALE) this.stale--
    else this.keptLess(i)
    this.keptMore(cell)
    this.own.delete(i)
    this.formulaAt.delete(i)
    this.kinds[i] = cell.kind
    this.nums[i] = cell.kind === CELL_NUMBER ? cell.num : 0
    if (cell.kind === CELL_VALUE) this.own.set(i, cell.value)
    else if (cell.kind === CELL_LINK) this.own.set(i, cell.target)
    else if (cell.kind === CELL_FORMULA && formula !== null) this.formulaAt.set(i, formula)
    if (!this.computed && this.hashes[i] !== hash) {
      this.hashes[i] = hash
      this.moved.add(i)
    }
  }

  /**
   * Every row set at once from a read of them all, in the column's order
   * (FX4 step 7): its arrays taken whole, with the hash order the read made
   * (on the thread past 5,000 rows), so a million rows land with no row set
   * one at a time and no sort here.
   */
  fill(read: {
    kinds: Uint8Array
    nums: Float64Array
    hashes: Int32Array
    order?: Int32Array
    numbers?: KeptNumbers | null
    own: Iterable<[number, FormulaValue | string]>
    formulas: Iterable<[number, string]>
  }): void {
    this.kinds = read.kinds
    this.nums = read.nums
    if (!this.computed) {
      this.hashes = read.hashes
      this.order = read.order ?? hashOrder(read.hashes)
    }
    this.own.clear()
    this.formulaAt.clear()
    for (const [i, v] of read.own) this.own.set(i, v)
    for (const [i, id] of read.formulas) this.formulaAt.set(i, id)
    this.moved.clear()
    this.stale = 0
    this.firstStale = this.length
    this.kept = read.numbers === undefined ? keptNumbersOf(read.kinds, read.nums) : read.numbers
    this.summed = undefined
  }

  /** Row `i` to read or work out again. */
  staleRow(i: number): void {
    if (i < 0 || i >= this.length || this.kinds[i] === CELL_STALE) return
    this.keptLess(i)
    this.summed = undefined
    this.kinds[i] = CELL_STALE
    this.stale++
    if (i < this.firstStale) this.firstStale = i
  }

  /** Every row to read or work out again. */
  allStale(): void {
    for (let i = 0; i < this.length; i++) this.staleRow(i)
  }

  /** The stale rows, in order, up to `limit`. */
  staleRows(limit = Infinity): number[] {
    const out: number[] = []
    let i = this.firstStale
    while (i < this.length && this.kinds[i] !== CELL_STALE) i++
    this.firstStale = i
    for (; i < this.length && out.length < limit; i++) if (this.kinds[i] === CELL_STALE) out.push(i)
    return out
  }

  /** The rows whose value block hashes to `hash`: none for a computed property. */
  rowsHashed(hash: number): number[] {
    if (this.computed) return []
    this.reorder()
    return rowsWithHash(this.hashes, this.order, hash)
  }

  /** The rows whose hash changed put back in the hash order: merged in one walk while they are few, the order made again when they are many. */
  private reorder(): void {
    if (this.moved.size === 0) return
    if (this.moved.size > this.length / 8) this.order = hashOrder(this.hashes)
    else {
      const kept: number[] = []
      for (const i of this.order) if (!this.moved.has(i)) kept.push(i)
      this.order = mergeByHash(this.hashes, kept, [...this.moved])
    }
    this.moved.clear()
  }

  /** The rows kept moved where `moved` says (-1 for a row gone), the rows new to the list stale. */
  splice(moved: Int32Array, n: number): void {
    this.ready()
    this.summed = undefined
    const kinds = new Uint8Array(n).fill(CELL_STALE)
    const nums = new Float64Array(n)
    const hashes = new Int32Array(this.computed ? 0 : n)
    const own = new Map(this.own)
    const formulaAt = new Map(this.formulaAt)
    this.own.clear()
    this.formulaAt.clear()
    let kept = 0
    for (let i = 0; i < moved.length; i++) {
      const to = moved[i] ?? -1
      // A row gone (a node untagged): its number taken out of the kept numbers.
      if (to < 0) this.keptLess(i)
      if (to < 0) continue
      kinds[to] = this.kinds[i] ?? CELL_STALE
      nums[to] = this.nums[i] ?? 0
      if (!this.computed) hashes[to] = this.hashes[i] ?? 0
      const o = own.get(i)
      if (o !== undefined) this.own.set(to, o)
      const f = formulaAt.get(i)
      if (f !== undefined) this.formulaAt.set(to, f)
      if (kinds[to] !== CELL_STALE) kept++
    }
    this.kinds = kinds
    this.nums = nums
    this.hashes = hashes
    this.stale = n - kept
    this.firstStale = 0
    if (!this.computed) this.orderSpliced(moved, n)
  }

  /** The hash order following a splice: the rows kept renumbered, those new to the list (hash 0) merged in, those whose hash changed left to `reorder`. */
  private orderSpliced(moved: Int32Array, n: number): void {
    const renumbered = new Set<number>()
    for (const i of this.moved) {
      const to = moved[i] ?? -1
      if (to >= 0) renumbered.add(to)
    }
    const old: number[] = []
    const placed = new Uint8Array(n)
    for (const i of this.order) {
      const to = moved[i] ?? -1
      if (to < 0 || this.moved.has(i)) continue
      old.push(to)
      placed[to] = 1
    }
    const fresh: number[] = []
    for (let i = 0; i < n; i++) if (placed[i] === 0 && !renumbered.has(i)) fresh.push(i)
    this.order = mergeByHash(this.hashes, old, fresh)
    this.moved.clear()
    for (const i of renumbered) this.moved.add(i)
  }
}

/** A tag's list (FX4 2.13): the names its carriers may carry, and its lineage's tag blocks, those in the Trash among them. */
export interface TagLineage {
  readonly names: ReadonlySet<string>
  readonly blocks: ReadonlySet<string>
}

/** A row put in by a placement: where among the rows kept it goes, and its columns' row. */
export interface PlacedRow {
  at: number
  from: ListColumns
  j: number
}

/**
 * A list's values that are no number, by row (a text, a date, a link's
 * target): the read's pairs taken as they come, in row order, with no copy,
 * and the rows set since kept over them. A million carriers' names land
 * with no map made of them (FX4 step 7).
 */
class RowValues {
  private read: OwnValues = { at: [], values: [] }
  private readonly changed = new Map<number, FormulaValue | string | null>()

  /** The values of a read, in row order. */
  take(read: OwnValues): void {
    this.read = read
    this.changed.clear()
  }

  clear(): void {
    this.take({ at: [], values: [] })
  }

  get(i: number): FormulaValue | string | undefined {
    const changed = this.changed.get(i)
    if (changed !== undefined) return changed ?? undefined
    return ownValueAt(this.read, i)
  }

  set(i: number, v: FormulaValue | string): void {
    this.changed.set(i, v)
  }

  delete(i: number): void {
    if (this.get(i) === undefined) this.changed.delete(i)
    else this.changed.set(i, null)
  }
}

/** A list a formula reads, as columns. */
export class KeptList {
  search = false
  /** A tag's list: its carriers, in their blocks' order. */
  tag: TagLineage | null = null
  /** The properties read across its rows, by definition (FX4). */
  readonly columns = new Map<string, FieldColumn>()
  /** Counts each change to its rows: a column read out lands only on the rows it was read for. */
  version = 0
  /** `reading`: its first read is out, and its readers are pending. `gone`: its node is gone, and it has no rows. */
  state: 'ready' | 'reading' | 'gone' = 'reading'
  /** A read out; `touched` when a change set named the list meanwhile, so the read lands and is made again. */
  out = false
  touched = false
  rowids: Float64Array = new Float64Array(0)
  kinds: Uint8Array = new Uint8Array(0)
  nums: Float64Array = new Float64Array(0)
  hashes: Int32Array = new Int32Array(0)
  order: Int32Array = new Int32Array(0)
  /** The formula rows' ids, by row. */
  formulaAt = new Map<number, string>()
  /** The ids of its formula rows: a change of their value reaches this list's readers. */
  formulaRows = new Set<string>()
  /** The value, or the link's target, of each row whose cell is no number, by row. */
  readonly own = new RowValues()

  constructor(readonly node: string) {}

  get length(): number {
    return this.rowids.length
  }

  /** Whether its rows are kept by their blocks' rowids: a search node's results, a tag's carriers. */
  get byBlock(): boolean {
    return this.search || this.tag !== null
  }

  /** Whether a change set named the list while its read was out, cleared. */
  takeTouched(): boolean {
    const was = this.touched
    this.touched = false
    return was
  }

  /** Columns set from a read, or let go with null (its node gone). */
  set(columns: ListColumns | null): void {
    this.formulaAt.clear()
    this.formulaRows.clear()
    this.own.clear()
    this.columns.clear()
    this.version++
    if (columns === null) {
      this.state = 'gone'
      this.rowids = new Float64Array(0)
      this.kinds = new Uint8Array(0)
      this.nums = new Float64Array(0)
      this.hashes = new Int32Array(0)
      this.order = new Int32Array(0)
      return
    }
    this.state = 'ready'
    this.rowids = columns.rowids
    this.kinds = columns.kinds
    this.nums = columns.nums
    this.hashes = columns.hashes
    this.order = columns.order
    for (const [i, id] of columns.formulas) {
      this.formulaAt.set(i, id)
      this.formulaRows.add(id)
    }
    this.own.take(columns.own)
  }

  /** The rows whose block's id hashes to `hash`: those that may be it, which a read confirms. */
  rowsHashed(hash: number): number[] {
    return rowsWithHash(this.hashes, this.order, hash)
  }

  /** Row `i` to read or work out again in every property column. */
  staleRow(i: number): void {
    for (const column of this.columns.values()) column.staleRow(i)
  }

  /** The cell of row `i`; a formula row's when `isFormula` says its id is still a formula. */
  cellAt(i: number, isFormula: (id: string) => boolean): Cell {
    switch (this.kinds[i]) {
      case CELL_NUMBER:
        return { kind: CELL_NUMBER, num: this.nums[i] ?? 0 }
      case CELL_FORMULA: {
        const id = this.formulaAt.get(i)
        return id !== undefined && isFormula(id) ? { kind: CELL_FORMULA } : { kind: CELL_EMPTY }
      }
      case CELL_LINK: {
        const target = this.own.get(i)
        return typeof target === 'string' ? { kind: CELL_LINK, target } : { kind: CELL_EMPTY }
      }
      case CELL_VALUE: {
        const v = this.own.get(i)
        return v === undefined || typeof v === 'string' ? { kind: CELL_EMPTY } : { kind: CELL_VALUE, value: v }
      }
      default:
        return { kind: CELL_EMPTY }
    }
  }

  /** The rows before `upTo` as the evaluator names them: a formula row by its id, any other by its index. */
  refs(upTo = this.length): FormulaRow[] {
    const out: FormulaRow[] = new Array<FormulaRow>(upTo)
    for (let i = 0; i < upTo; i++) out[i] = this.kinds[i] === CELL_FORMULA ? (this.formulaAt.get(i) ?? i) : i
    return out
  }

  /** Row `i`'s cell set from a read of block `id`; null for a row gone (the list's own read takes it away). */
  setCell(i: number, id: string, cell: Cell | null): void {
    const was = this.formulaAt.get(i)
    this.own.delete(i)
    this.formulaAt.delete(i)
    if (was !== undefined && ![...this.formulaAt.values()].includes(was)) this.formulaRows.delete(was)
    const kind = cell === null ? CELL_EMPTY : cell.kind
    this.kinds[i] = kind
    this.nums[i] = cell?.kind === CELL_NUMBER ? cell.num : 0
    if (cell?.kind === CELL_VALUE) this.own.set(i, cell.value)
    else if (cell?.kind === CELL_LINK) this.own.set(i, cell.target)
    else if (kind === CELL_FORMULA) {
      this.formulaAt.set(i, id)
      this.formulaRows.add(id)
    }
  }

  /**
   * The rows `gone` taken out and the rows `placed` put in, each before the
   * kept row at its `at` (an index among the rows kept, in their order): the
   * columns and the hash order made again in one walk each, with no sort of
   * the rows kept.
   */
  splice(gone: ReadonlySet<number>, placed: readonly PlacedRow[]): void {
    const n = this.length - gone.size + placed.length
    const next: ListColumns = {
      rowids: new Float64Array(n),
      kinds: new Uint8Array(n),
      nums: new Float64Array(n),
      hashes: new Int32Array(n),
      order: new Int32Array(n),
      formulas: [],
      own: { at: [], values: [] },
    }
    const moved = new Int32Array(this.length).fill(-1)
    const fresh: number[] = []
    const byAt = new Map<number, PlacedRow[]>()
    for (const p of placed) byAt.set(p.at, [...(byAt.get(p.at) ?? []), p])
    let w = 0
    let kept = 0
    const put = (from: ListColumns | KeptList, j: number, formula: string | undefined, own: FormulaValue | string | undefined) => {
      next.rowids[w] = from.rowids[j] ?? 0
      next.kinds[w] = from.kinds[j] ?? CELL_EMPTY
      next.nums[w] = from.nums[j] ?? 0
      next.hashes[w] = from.hashes[j] ?? 0
      if (formula !== undefined) next.formulas.push([w, formula])
      if (own !== undefined) {
        next.own.at.push(w)
        next.own.values.push(own)
      }
      w++
    }
    const placeAt = (at: number) => {
      for (const p of byAt.get(at) ?? []) {
        fresh.push(w)
        put(p.from, p.j, p.from.formulas.find(([j]) => j === p.j)?.[1], ownValueAt(p.from.own, p.j))
      }
    }
    for (let i = 0; i < this.length; i++) {
      if (gone.has(i)) continue
      placeAt(kept++)
      moved[i] = w
      put(this, i, this.formulaAt.get(i), this.own.get(i))
    }
    placeAt(kept)
    next.order = this.mergedOrder(moved, fresh, next.hashes)
    const columns = [...this.columns.values()]
    this.set(next)
    // The property columns follow the rows: the rows new to the list are stale in them.
    for (const column of columns) {
      column.splice(moved, n)
      this.columns.set(column.def, column)
    }
  }

  /** The hash order of the rows kept, renumbered, merged with the rows put in. */
  private mergedOrder(moved: Int32Array, fresh: number[], hashes: Int32Array): Int32Array {
    const old: number[] = []
    for (const i of this.order) {
      const to = moved[i] ?? -1
      if (to >= 0) old.push(to)
    }
    return mergeByHash(hashes, old, fresh)
  }
}

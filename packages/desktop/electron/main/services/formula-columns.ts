// A list a formula reads, kept as columns that hold no id strings (FX2,
// docs/plans/fx2-formula-rows.md 2.4 as built). A million rows read cost 25
// bytes each: a row's identity (its placement's rowid, or its block's for a
// search node's results), its cell's kind and number, a 32-bit hash of its
// block's id, and its place in the list's rows sorted by that hash. Only a
// formula row keeps its id (the evaluator leaves the formula's own row out by
// it). No row keeps its text (FX4 step 7): the kind says a row is text, a
// link or another value, a date and a truth are held as numbers
// (`formula-cells.ts`, `packCell`), and the value itself is read from the
// row's block when a formula asks for it (`formula-rows-asked.ts`).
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
// computed one's its cell alone (9 bytes), with its text or its error kept by
// row, since no block holds those. A row stale is read or worked out again
// when a formula next reads it (`formula-field-columns.ts`).

import { approxAdd, fnv1a32, type FormulaNumbers, type FormulaRow, type FormulaValue } from '@aleph/shared'
import { CELL_EMPTY, CELL_FORMULA, CELL_LINK, CELL_NUMBER, CELL_TEXT, CELL_VALUE, packCell, unpackCell, type Cell } from './formula-cells.js'
import { adopt, orderWith, orderWithout, roomFrom, rowIn, rowOut, shiftRows, withRoom } from './formula-row-arrays.js'

/** A block id's 32-bit hash (FNV-1a over its UTF-16 code units, `fnv1a32`). */
export function rowHash(id: string): number {
  return fnv1a32(id)
}

/** How the keeper hashes a block's id: `rowHash`, or a weaker one a test sets to make collisions. */
export type RowHash = (id: string) => number

/**
 * A list's rows as a read gives them, in the list's order, sent between
 * threads: each row's identity, cell kind, number and id hash, the rows
 * sorted by hash, and the ids of its formula rows, by row. No text: a
 * million carriers' names are never read, kept or sent. `nums` is empty
 * while no row holds a number but zero: a tag's carriers, named in words,
 * keep 17 bytes a row.
 */
export interface ListColumns {
  rowids: Float64Array
  kinds: Uint8Array
  nums: Float64Array
  hashes: Int32Array
  order: Int32Array
  formulas: Array<[number, string]>
}

/** What a column holds of a row whose value is read from its block when a formula asks for it. */
export const ASK = 'ask'

/** Rows gathered one at a time, then made columns. */
export class ColumnsBuilder {
  private readonly rowids: number[] = []
  private readonly kinds: number[] = []
  private readonly nums: number[] = []
  private readonly hashes: number[] = []
  private readonly formulas: Array<[number, string]> = []
  /** Whether a row holds a number but zero. */
  private numbered = false

  constructor(private readonly hash: RowHash) {}

  push(id: string, rowid: number, cell: Cell): void {
    const i = this.rowids.length
    const packed = packCell(cell)
    this.rowids.push(rowid)
    this.kinds.push(packed.kind)
    this.nums.push(packed.num)
    if (packed.num !== 0) this.numbered = true
    this.hashes.push(this.hash(id))
    if (cell.kind === CELL_FORMULA) this.formulas.push([i, id])
  }

  done(): ListColumns {
    const hashes = roomFrom(NO_HASHES, this.hashes)
    return {
      rowids: roomFrom(NO_NUMS, this.rowids),
      kinds: roomFrom(NO_KINDS, this.kinds),
      nums: this.numbered ? roomFrom(NO_NUMS, this.nums) : NO_NUMS,
      hashes,
      order: hashOrder(hashes),
      formulas: this.formulas,
    }
  }
}

const SLOT_BITS = 2 ** 21

/** Empty arrays, one of each kind a column holds: what a column with no rows starts from, and the kind `withRoom` makes. */
const NO_NUMS = new Float64Array(0)
const NO_KINDS = new Uint8Array(0)
const NO_HASHES = new Int32Array(0)

/** A splice of this many rows or fewer moves the rows in place; a larger one makes the arrays again in one walk. */
const IN_PLACE = 4

/** The rows' indexes sorted by hash, then by index: one numeric sort of packed keys while the list is under two million rows. */
export function hashOrder(hashes: Int32Array): Int32Array {
  const n = hashes.length
  const order = withRoom(NO_HASHES, n)
  if (n >= SLOT_BITS) {
    for (let i = 0; i < n; i++) order[i] = i
    return order.sort((a, b) => (hashes[a] ?? 0) - (hashes[b] ?? 0) || a - b)
  }
  // (hash + 2^31) · 2^21 + index stays under 2^53: exact in a double.
  const keys = new Float64Array(n)
  for (let i = 0; i < n; i++) keys[i] = ((hashes[i] ?? 0) + 2 ** 31) * SLOT_BITS + i
  keys.sort()
  for (let k = 0; k < n; k++) order[k] = (keys[k] ?? 0) % SLOT_BITS
  return order
}

/** Rows in hash order (`sorted`) merged with rows in any order (`fresh`), in one walk: the merged hash order. */
function mergeByHash(hashes: Int32Array, sorted: readonly number[], fresh: number[]): Int32Array {
  const key = (i: number) => hashes[i] ?? 0
  fresh.sort((a, b) => key(a) - key(b) || a - b)
  const out = withRoom(NO_HASHES, sorted.length + fresh.length)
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

/** The numbers of a column's rows before `upTo` read from its arrays, in order, its text rows counted; null when a row is anything but a number, text or empty. */
export function numbersOf(kinds: Uint8Array, nums: Float64Array, upTo: number): FormulaNumbers | null {
  let sum = 0
  let count = 0
  let texts = 0
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < upTo; i++) {
    const kind = kinds[i]
    if (kind === CELL_EMPTY) continue
    if (kind === CELL_TEXT) {
      texts++
      continue
    }
    if (kind !== CELL_NUMBER) return null
    const n = nums[i] ?? 0
    sum = approxAdd(sum, n)
    count++
    if (n < min) min = n
    if (n > max) max = n
  }
  return count === 0 ? { count, sum: 0, min: 0, max: 0, texts } : { count, sum, min, max, texts }
}

/** The largest whole number a kept sum holds: below it, adding and taking away whole numbers is exact, as LibreOffice's tolerance leaves them (2^47). */
const WHOLE_LIMIT = 2 ** 47

/** Whether a kept sum can take `n`: a whole number, small enough to stay exact. */
function wholeFits(n: number, sum: number): boolean {
  return Number.isInteger(n) && Math.abs(n) < WHOLE_LIMIT && Math.abs(sum + n) < WHOLE_LIMIT
}

/** A whole column's numbers, kept (FX4 step 7): its rows not stale, while each is a whole number, text or empty. */
export interface KeptNumbers {
  sum: number
  count: number
  min: number
  max: number
  /** How many rows are text. */
  texts: number
  /** Whether min and max still hold: a row taken away that held one leaves them to be read again. */
  extremes: boolean
}

/** A row of a property column to read or work out again. */
export const CELL_STALE = 255

/** A property column's row as a formula reads it: its cell, and a formula value's id. */
export interface ColumnCell {
  readonly cell: Cell
  readonly formula?: string
}

/** Whether a column's byte says the row's value is held outside its number: text, a link's target, another value. */
function asksBlock(kind: number): boolean {
  return kind === CELL_TEXT || kind === CELL_LINK || kind === CELL_VALUE
}

/** The numbers of rows read, kept as a column keeps them (FX4 step 7): null when a row is anything but a whole number that fits, text or empty. */
export function keptNumbersOf(kinds: Uint8Array, nums: Float64Array): KeptNumbers | null {
  const kept: KeptNumbers = { sum: 0, count: 0, min: 0, max: 0, texts: 0, extremes: true }
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] === CELL_EMPTY) continue
    if (kinds[i] === CELL_TEXT) {
      kept.texts++
      continue
    }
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
 * list: each row's cell kind and number, a formula value's id; for a stored
 * property, its value block's hash and the rows sorted by it, so a change
 * set naming the value block finds its rows with no statement. A stored
 * row's text, link or other value is read from its value block when asked
 * (`ASK`); a computed row's text or error is kept here, by row.
 */
export class FieldColumn {
  kinds: Uint8Array
  nums: Float64Array
  hashes: Int32Array
  order: Int32Array
  /** A computed column's values that no number holds: a row's text, or its error. */
  private readonly own = new Map<number, FormulaValue>()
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
  /**
   * A built-in column's walks (FX6, D23, `formula-built-ins.ts`): the hashes
   * of the nodes they passed above its rows, and of the days they reached. A
   * change set naming one makes the whole column stale. Hashes alone: a
   * column holds no id.
   */
  readonly walked = new Set<number>()
  readonly reached = new Set<number>()

  /** Every row stale, and its other arrays made only when a row is first set (`ready`): a column read whole takes the read's (FX4 step 7). */
  constructor(
    readonly def: string,
    readonly computed: boolean,
    n: number,
  ) {
    this.kinds = withRoom(NO_KINDS, n).fill(CELL_STALE)
    this.nums = NO_NUMS
    this.hashes = NO_HASHES
    this.order = NO_HASHES
    this.stale = n
    this.firstStale = 0
    // No row set yet: the numbers of none, each row added as it is set, so a column worked out whole has its numbers when it ends.
    this.kept = { sum: 0, count: 0, min: 0, max: 0, texts: 0, extremes: true }
  }

  /** The numbers, hashes and hash order made for every row, once a row is set one at a time. */
  private ready(): void {
    const n = this.kinds.length
    if (this.nums.length === n) return
    this.nums = withRoom(NO_NUMS, n)
    if (this.computed) return
    this.hashes = withRoom(NO_HASHES, n)
    this.order = withRoom(NO_HASHES, n)
    for (let i = 0; i < n; i++) this.order[i] = i
  }

  get length(): number {
    return this.kinds.length
  }

  /** Row `i`'s cell, a formula value's id with it; `ASK` for a stored row whose value its block holds; null while it is stale. */
  cellAt(i: number): ColumnCell | typeof ASK | null {
    const kind = this.kinds[i] ?? CELL_EMPTY
    if (kind === CELL_STALE) return null
    if (kind === CELL_FORMULA) {
      const formula = this.formulaAt.get(i)
      return formula === undefined ? { cell: { kind: CELL_EMPTY } } : { cell: { kind: CELL_FORMULA }, formula }
    }
    const held = unpackCell(kind, this.nums[i] ?? 0)
    if (held !== null) return { cell: held }
    if (!this.computed) return ASK
    const v = this.own.get(i)
    return { cell: v === undefined ? { kind: CELL_EMPTY } : { kind: CELL_VALUE, value: v } }
  }

  /** Whether row `i`'s value is read from its block when asked. */
  asks(i: number): boolean {
    return !this.computed && asksBlock(this.kinds[i] ?? CELL_EMPTY)
  }

  /** The numbers of its rows before `upTo`, in order, for the aggregates; null when a row is anything but a number, text or empty, or stale. */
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
    if (kept === null) return
    if (this.kinds[i] === CELL_TEXT) kept.texts--
    if (this.kinds[i] !== CELL_NUMBER) return
    const n = this.nums[i] ?? 0
    kept.sum -= n
    kept.count--
    if (n === kept.min || n === kept.max) kept.extremes = false
  }

  /** A row's new kind and number added into the kept numbers: a number by its value alone, text counted, anything else lets them go. */
  private keptMore(kind: number, num: number): void {
    const kept = this.kept
    if (kept === null || kind === CELL_EMPTY) return
    if (kind === CELL_TEXT) {
      kept.texts++
      return
    }
    if (kind !== CELL_NUMBER || !wholeFits(num, kept.sum)) {
      this.kept = null
      return
    }
    kept.sum += num
    kept.count++
    if (kept.count === 1) {
      kept.min = kept.max = num
      kept.extremes = true
    } else if (kept.extremes) {
      kept.min = Math.min(kept.min, num)
      kept.max = Math.max(kept.max, num)
    }
  }

  /** Row `i` set: its cell, a formula value's id for a formula, its value block's hash for a stored property. */
  set(i: number, cell: Cell, formula: string | null, hash: number): void {
    const { kind, num } = packCell(cell)
    this.put(i, kind, num, formula, hash)
    // A computed row's text or error is kept: no block holds it.
    if (this.computed && cell.kind === CELL_VALUE && asksBlock(kind)) this.own.set(i, cell.value)
  }

  /** Row `i` set from what a read carries of it: its kind, its number, a formula value's id, its value block's hash. */
  put(i: number, kind: number, num: number, formula: string | null, hash: number): void {
    this.ready()
    this.summed = undefined
    if (this.kinds[i] === CELL_STALE) this.stale--
    else this.keptLess(i)
    this.keptMore(kind, num)
    if (this.own.size > 0) this.own.delete(i)
    if (this.formulaAt.size > 0) this.formulaAt.delete(i)
    this.kinds[i] = kind
    this.nums[i] = num
    if (kind === CELL_FORMULA && formula !== null) this.formulaAt.set(i, formula)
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
    formulas: Iterable<[number, string]>
  }): void {
    adopt(read.kinds, read.nums, read.hashes)
    if (read.order !== undefined) adopt(read.order)
    this.kinds = read.kinds
    this.nums = read.nums
    if (!this.computed) {
      this.hashes = read.hashes
      this.order = read.order ?? hashOrder(read.hashes)
    }
    this.own.clear()
    this.formulaAt.clear()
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
    const kinds = withRoom(NO_KINDS, n).fill(CELL_STALE)
    const nums = withRoom(NO_NUMS, n)
    const hashes = this.computed ? NO_HASHES : withRoom(NO_HASHES, n)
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

  /** Whether its numbers, hashes and order are made (`ready`): a column no row was set in holds its kinds alone. */
  private get made(): boolean {
    return this.nums.length === this.kinds.length
  }

  /** A row new to the list put in at `at`, stale, the rows at and after it moved down one in place. */
  rowIn(at: number): void {
    const made = this.made
    this.summed = undefined
    this.kinds = rowIn(this.kinds, at, CELL_STALE)
    this.stale++
    if (at < this.firstStale) this.firstStale = at
    shiftRows(this.own, at, 1)
    shiftRows(this.formulaAt, at, 1)
    if (!made) return
    this.nums = rowIn(this.nums, at, 0)
    if (this.computed) return
    this.reorder()
    this.hashes = rowIn(this.hashes, at, 0)
    this.order = orderWith(this.order, this.hashes, at)
  }

  /** Row `i` taken out (a node untagged), its number out of the kept numbers, the rows after it moved up one in place. */
  rowOut(i: number): void {
    const made = this.made
    this.summed = undefined
    if (this.kinds[i] === CELL_STALE) this.stale--
    else this.keptLess(i)
    if (made && !this.computed) {
      this.reorder()
      this.order = orderWithout(this.order, this.hashes, i)
      this.hashes = rowOut(this.hashes, i)
    }
    if (made) this.nums = rowOut(this.nums, i)
    this.kinds = rowOut(this.kinds, i)
    this.own.delete(i)
    shiftRows(this.own, i + 1, -1)
    this.formulaAt.delete(i)
    shiftRows(this.formulaAt, i + 1, -1)
    if (i < this.firstStale) this.firstStale--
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

/** A list a formula reads, as columns. */
export class KeptList {
  search = false
  /** A tag's list: its carriers, in their blocks' order. */
  tag: TagLineage | null = null
  /** A list read from the graph (FX6, `formula-graph-lists.ts`): its node is its source's key. */
  graph = false
  /** The nodes a graph list would hold had they a row or were they out of the Trash (`formula-graph-lists.ts`): one named by a change set reads the list again. */
  waits: readonly string[] = []
  /**
   * A list a computed column's row read for itself and no one keeps (FX6,
   * D22, `RowEvaluating`): its columns are read and worked out where it
   * stands, never on the search thread or in slices, since nothing would land
   * them.
   */
  now = false
  /** The properties read across its rows, by definition (FX4). */
  readonly columns = new Map<string, FieldColumn>()
  /** Counts each change to its rows: a column read out lands only on the rows it was read for. */
  version = 0
  /** `reading`: its first read is out, and its readers are pending. `gone`: its node is gone, and it has no rows. */
  state: 'ready' | 'reading' | 'gone' = 'reading'
  /** A read out; `touched` when a change set named the list meanwhile, so the read lands and is made again. */
  out = false
  touched = false
  rowids: Float64Array = NO_NUMS
  kinds: Uint8Array = NO_KINDS
  nums: Float64Array = NO_NUMS
  hashes: Int32Array = NO_HASHES
  order: Int32Array = NO_HASHES
  /** The formula rows' ids, by row. */
  formulaAt = new Map<number, string>()
  /** The ids of its formula rows: a change of their value reaches this list's readers. */
  formulaRows = new Set<string>()

  constructor(readonly node: string) {}

  get length(): number {
    return this.rowids.length
  }

  /** Whether its rows are kept by their blocks' rowids: a search node's results, a tag's carriers, a graph list's nodes. */
  get byBlock(): boolean {
    return this.search || this.tag !== null || this.graph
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
    this.columns.clear()
    this.version++
    if (columns === null) {
      this.state = 'gone'
      this.rowids = NO_NUMS
      this.kinds = NO_KINDS
      this.nums = NO_NUMS
      this.hashes = NO_HASHES
      this.order = NO_HASHES
      return
    }
    this.state = 'ready'
    adopt(columns.rowids, columns.kinds, columns.nums, columns.hashes, columns.order)
    this.rowids = columns.rowids
    this.kinds = columns.kinds
    this.nums = columns.nums
    this.hashes = columns.hashes
    this.order = columns.order
    for (const [i, id] of columns.formulas) {
      this.formulaAt.set(i, id)
      this.formulaRows.add(id)
    }
  }

  /** The rows whose block's id hashes to `hash`: those that may be it, which a read confirms. */
  rowsHashed(hash: number): number[] {
    return rowsWithHash(this.hashes, this.order, hash)
  }

  /** Row `i` to read or work out again in every property column. */
  staleRow(i: number): void {
    for (const column of this.columns.values()) column.staleRow(i)
  }

  /** The cell of row `i`; a formula row's when `isFormula` says its id is still a formula; `ASK` for a row whose value its block holds. */
  cellAt(i: number, isFormula: (id: string) => boolean): Cell | typeof ASK {
    const kind = this.kinds[i] ?? CELL_EMPTY
    if (kind === CELL_FORMULA) {
      const id = this.formulaAt.get(i)
      return id !== undefined && isFormula(id) ? { kind: CELL_FORMULA } : { kind: CELL_EMPTY }
    }
    return unpackCell(kind, this.nums[i] ?? 0) ?? ASK
  }

  /** Whether row `i`'s value is read from its block when asked. */
  asks(i: number): boolean {
    return asksBlock(this.kinds[i] ?? CELL_EMPTY)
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
    this.formulaAt.delete(i)
    if (was !== undefined && ![...this.formulaAt.values()].includes(was)) this.formulaRows.delete(was)
    const { kind, num } = cell === null ? { kind: CELL_EMPTY, num: 0 } : packCell(cell)
    this.kinds[i] = kind
    // The numbers are made with the first row that holds one.
    if (num !== 0 && this.nums.length === 0) this.nums = withRoom(NO_NUMS, this.length)
    this.nums[i] = num
    if (kind === CELL_FORMULA) {
      this.formulaAt.set(i, id)
      this.formulaRows.add(id)
    }
  }

  /**
   * The rows `gone` taken out and the rows `placed` put in, each before the
   * kept row at its `at` (an index among the rows kept, in their order): the
   * rows after a change moved in place for a few rows (a node tagged, a row
   * moved), the columns and the hash order made again in one walk each for
   * more, with no sort of the rows kept.
   */
  splice(gone: ReadonlySet<number>, placed: readonly PlacedRow[]): void {
    if (gone.size + placed.length <= IN_PLACE) {
      this.version++
      for (const i of [...gone].sort((a, b) => b - a)) this.rowOut(i)
      // The last place first, so each `at` still counts the rows kept; the rows put in at one place stay in their order.
      const last = placed.map((p, k) => ({ p, k })).sort((a, b) => b.p.at - a.p.at || b.k - a.k)
      for (const { p } of last) this.rowIn(p.at, p.from, p.j)
      return
    }
    const n = this.length - gone.size + placed.length
    const numbered = this.nums.length > 0 || placed.some((p) => p.from.nums.length > 0)
    const next: ListColumns = {
      rowids: withRoom(NO_NUMS, n),
      kinds: withRoom(NO_KINDS, n),
      nums: numbered ? withRoom(NO_NUMS, n) : NO_NUMS,
      hashes: withRoom(NO_HASHES, n),
      order: NO_HASHES,
      formulas: [],
    }
    const moved = new Int32Array(this.length).fill(-1)
    const fresh: number[] = []
    const byAt = new Map<number, PlacedRow[]>()
    for (const p of placed) byAt.set(p.at, [...(byAt.get(p.at) ?? []), p])
    let w = 0
    let kept = 0
    const put = (from: ListColumns | KeptList, j: number, formula: string | undefined) => {
      next.rowids[w] = from.rowids[j] ?? 0
      next.kinds[w] = from.kinds[j] ?? CELL_EMPTY
      next.nums[w] = from.nums[j] ?? 0
      next.hashes[w] = from.hashes[j] ?? 0
      if (formula !== undefined) next.formulas.push([w, formula])
      w++
    }
    const placeAt = (at: number) => {
      for (const p of byAt.get(at) ?? []) {
        fresh.push(w)
        put(p.from, p.j, p.from.formulas.find(([j]) => j === p.j)?.[1])
      }
    }
    for (let i = 0; i < this.length; i++) {
      if (gone.has(i)) continue
      placeAt(kept++)
      moved[i] = w
      put(this, i, this.formulaAt.get(i))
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

  /** Row `i` taken out of the list and of each property column, in place. */
  private rowOut(i: number): void {
    for (const column of this.columns.values()) column.rowOut(i)
    this.order = orderWithout(this.order, this.hashes, i)
    this.rowids = rowOut(this.rowids, i)
    this.kinds = rowOut(this.kinds, i)
    this.hashes = rowOut(this.hashes, i)
    if (this.nums.length > 0) this.nums = rowOut(this.nums, i)
    const was = this.formulaAt.get(i)
    this.formulaAt.delete(i)
    shiftRows(this.formulaAt, i + 1, -1)
    if (was !== undefined && ![...this.formulaAt.values()].includes(was)) this.formulaRows.delete(was)
  }

  /** Row `j` of `from` put in at `at`, stale in each property column, in place. */
  private rowIn(at: number, from: ListColumns, j: number): void {
    const num = from.nums[j] ?? 0
    if (num !== 0 && this.nums.length === 0) this.nums = withRoom(NO_NUMS, this.length)
    if (this.nums.length > 0) this.nums = rowIn(this.nums, at, num)
    this.rowids = rowIn(this.rowids, at, from.rowids[j] ?? 0)
    this.kinds = rowIn(this.kinds, at, from.kinds[j] ?? CELL_EMPTY)
    this.hashes = rowIn(this.hashes, at, from.hashes[j] ?? 0)
    this.order = orderWith(this.order, this.hashes, at)
    shiftRows(this.formulaAt, at, 1)
    const formula = from.formulas.find(([row]) => row === j)?.[1]
    if (formula !== undefined) {
      this.formulaAt.set(at, formula)
      this.formulaRows.add(formula)
    }
    for (const column of this.columns.values()) column.rowIn(at)
  }
}

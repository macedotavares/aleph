// The typed arrays a kept list grows and shrinks a row at a time (FX4 step
// 7, docs/plans/fx4-formulas-in-fields.md 2.20): a node tagged while a
// million-row list is kept moves the rows after it in place, where making
// every array again held the main process four frames.
//
// An array made here has room for a 64th more rows past its end (64 at
// least), and an array a read hands over whole is taken with its buffer
// (`adopt`): a row put in grows the view into that room, and a copy is made
// only when the room runs out. A hash order (the rows sorted by a 32-bit
// hash, then by index) follows in one pass: the rows after the change
// renumbered, the row itself placed or taken by a binary search.

export type Rows = Float64Array | Int32Array | Uint8Array

/** The buffers whose bytes past a view's end are that view's to grow into. */
const roomy = new WeakSet<ArrayBufferLike>()

/** A view of `n` rows over `buffer`, of `like`'s kind. */
function viewOf<T extends Rows>(like: T, buffer: ArrayBuffer, n: number): T {
  if (like instanceof Float64Array) return new Float64Array(buffer, 0, n) as T
  if (like instanceof Int32Array) return new Int32Array(buffer, 0, n) as T
  return new Uint8Array(buffer, 0, n) as T
}

/** `n` zeros of `like`'s kind, with room to grow in place. */
export function withRoom<T extends Rows>(like: T, n: number): T {
  const buffer = new ArrayBuffer((n + Math.max(64, n >> 6)) * like.BYTES_PER_ELEMENT)
  roomy.add(buffer)
  return viewOf(like, buffer, n)
}

/** `values` as an array of `like`'s kind, with room to grow in place. */
export function roomFrom<T extends Rows>(like: T, values: ArrayLike<number>): T {
  const out = withRoom(like, values.length)
  out.set(values)
  return out
}

/** Arrays a read made, taken whole by the list: the room their buffers hold is theirs. */
export function adopt(...arrays: readonly Rows[]): void {
  for (const a of arrays) if (a.byteOffset === 0) roomy.add(a.buffer)
}

/** `a` with one row more: the same bytes while its buffer has room, else a copy with room. */
function oneMore<T extends Rows>(a: T): T {
  const n = a.length + 1
  if (a.byteOffset === 0 && roomy.has(a.buffer) && n * a.BYTES_PER_ELEMENT <= a.buffer.byteLength && a.buffer instanceof ArrayBuffer)
    return viewOf(a, a.buffer, n)
  const out = withRoom(a, n)
  out.set(a)
  return out
}

/** `a` with `value` put in at `at`, the rows at and after it moved down one. */
export function rowIn<T extends Rows>(a: T, at: number, value: number): T {
  const n = a.length
  const out = oneMore(a)
  out.copyWithin(at + 1, at, n)
  out[at] = value
  return out
}

/** `a` with row `at` taken out, the rows after it moved up one, in place. */
export function rowOut<T extends Rows>(a: T, at: number): T {
  a.copyWithin(at, at + 1)
  return a.subarray(0, a.length - 1) as T
}

/** Where row `i` stands, or would, in a hash order: the first place whose row is not before it by hash, then by index. */
function placeIn(order: Int32Array, n: number, hashes: Int32Array, i: number): number {
  const h = hashes[i] ?? 0
  let lo = 0
  let hi = n
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const row = order[mid] ?? 0
    const rowHash = hashes[row] ?? 0
    if (rowHash < h || (rowHash === h && row < i)) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** A hash order with row `at` put in: `hashes` holds the row already, and the rows at and after it are one higher. */
export function orderWith(order: Int32Array, hashes: Int32Array, at: number): Int32Array {
  const n = order.length
  const out = oneMore(order)
  for (let k = 0; k < n; k++) {
    const row = out[k] ?? 0
    if (row >= at) out[k] = row + 1
  }
  const place = placeIn(out, n, hashes, at)
  out.copyWithin(place + 1, place, n)
  out[place] = at
  return out
}

/** A hash order with row `i` taken out: `hashes` still holds the row, and the rows after it are one lower. */
export function orderWithout(order: Int32Array, hashes: Int32Array, i: number): Int32Array {
  const found = placeIn(order, order.length, hashes, i)
  const out = rowOut(order, order[found] === i ? found : order.indexOf(i))
  for (let k = 0; k < out.length; k++) {
    const row = out[k] ?? 0
    if (row > i) out[k] = row - 1
  }
  return out
}

/** A map by row with the rows from `from` on moved by one: down for a row put in, up for a row taken out. */
export function shiftRows<V>(map: Map<number, V>, from: number, by: 1 | -1): void {
  if (map.size === 0) return
  const moved: Array<[number, V]> = []
  for (const entry of map) if (entry[0] >= from) moved.push(entry)
  for (const [row] of moved) map.delete(row)
  for (const [row, value] of moved) map.set(row + by, value)
}

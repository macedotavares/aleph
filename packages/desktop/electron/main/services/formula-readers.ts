// Who reads what, as the formulas' keeper indexes it (FX2's reverse maps,
// FX4 step 7): a node's id to the formulas and cells that read it. Most ids
// have one reader (a value block read by its holder's cell), so one is kept
// as itself and a set made only for a second: 10,000 cells kept cost a map
// entry for each value block they read, with no set each.

import type { KeptList } from './formula-columns.js'
import type { Reads } from './formula-fields.js'

export class Readers {
  private readonly map = new Map<string, string | Set<string>>()

  get size(): number {
    return this.map.size
  }

  has(id: string): boolean {
    return this.map.has(id)
  }

  /** The readers of `id`; none when nothing reads it. */
  of(id: string): Iterable<string> {
    const got = this.map.get(id)
    return got === undefined ? [] : typeof got === 'string' ? [got] : got
  }

  add(id: string, reader: string): void {
    const got = this.map.get(id)
    if (got === undefined) this.map.set(id, reader)
    else if (typeof got === 'string') {
      if (got !== reader) this.map.set(id, new Set([got, reader]))
    } else got.add(reader)
  }

  remove(id: string, reader: string): void {
    const got = this.map.get(id)
    if (got === undefined) return
    if (typeof got === 'string') {
      if (got === reader) this.map.delete(id)
      return
    }
    got.delete(reader)
    if (got.size === 1) this.map.set(id, got.values().next().value ?? reader)
    else if (got.size === 0) this.map.delete(id)
  }

  clear(): void {
    this.map.clear()
  }
}

/** Who reads what, as the keeper holds it: a node's value, a list's rows, its kept lists, and what a formula read. */
export interface WhoReads {
  readonly byValue: Pick<Readers, 'of'>
  readonly byList: Pick<Readers, 'of'>
  readonly lists: ReadonlyMap<string, KeptList>
  readsOf(id: string): Reads | null | undefined
}

/** Who reads `id`'s value, and who reads a list holding it as a formula row. */
export function everyReader(who: WhoReads, id: string): string[] {
  const readers = [...who.byValue.of(id)]
  for (const list of who.lists.values()) if (list.formulaRows.has(id)) readers.push(...who.byList.of(list.node))
  return readers
}

/**
 * Every formula that reads `id`'s value, directly or through others (FX3
 * 2.4): by a link, or through a list it reads holding a formula that
 * reads it. A list read up to the reader's place (ABOVE) holds only the
 * formulas above the reader. The reverse maps walked, in memory: nothing
 * is evaluated or changed.
 */
export function dependentsOf(who: WhoReads, id: string): Set<string> {
  const out = new Set<string>()
  // An array's iterator walks what is pushed onto it as it goes.
  const queue = [id]
  for (const read of queue) {
    for (const r of readersOf(who, read)) {
      if (out.has(r)) continue
      out.add(r)
      queue.push(r)
    }
  }
  return out
}

/** The formulas that read `id`'s value: by a link, or through a list holding it as a row they read. */
function readersOf(who: WhoReads, id: string): string[] {
  const readers = [...who.byValue.of(id)]
  for (const list of who.lists.values()) {
    if (list.formulaRows.has(id)) for (const r of who.byList.of(list.node)) if (readsRow(who, r, list, id)) readers.push(r)
  }
  return readers
}

/** Whether `reader`, reading `list`, reads its formula row `row`: whole, or `row` above the reader's first row in it. */
function readsRow(who: WhoReads, reader: string, list: KeptList, row: string): boolean {
  const reads = who.readsOf(reader)
  if (reads === null || reads === undefined || reads.whole.has(list.node)) return true
  let rowAt = Infinity
  let readerAt = Infinity
  for (const [i, id] of list.formulaAt) {
    if (id === row) rowAt = Math.min(rowAt, i)
    if (id === reader) readerAt = Math.min(readerAt, i)
  }
  return rowAt < readerAt
}

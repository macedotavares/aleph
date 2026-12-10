// Who reads what, as the formulas' keeper indexes it (FX2's reverse maps,
// FX4 step 7): a node's id to the formulas and cells that read it. Most ids
// have one reader (a value block read by its holder's cell), so one is kept
// as itself and a set made only for a second: 10,000 cells kept cost a map
// entry for each value block they read, with no set each.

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

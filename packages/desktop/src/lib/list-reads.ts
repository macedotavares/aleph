// How each list on screen is read (docs/plans/list-filter-chain.md, Step 3): the
// options its registrations ask, each counted, and the reads that bring it up to
// date. Moved out of `DataVersion`, which holds one `ListReads` and calls it from
// every read it makes of a list.
//
// `list-reads.test.ts` holds the rules: a whole read wins over a window, any
// registration asks for the Library's orphans, every place a list shows is named
// once, a registration taken away stops counting, and the places a list takes
// from the list that shows it, or lent before it mounts (#1828).

import { LIST_FIRST_WINDOW, type ChildrenWindowRead, type ListAt } from '@aleph/shared'
import { NO_HELD, readsOf, type HeldList, type WindowRead } from './held-list.js'
import { listsOf, pathUnder, type ListPath } from './list-path.js'

/**
 * How a list is read: the Library's orphans alone (its filter,
 * `LibraryFilter`), or every row of it, for a reader that draws from the
 * whole list (the field definitions' pickers).
 */
export interface ListOptions {
  orphansOnly?: boolean
  whole?: boolean
  /** Where the list shows on screen: its places (`lib/list-path.ts`), from which the main process picks its filter (#1828). */
  within?: readonly ListPath[]
}

/** At most this many lists hold places lent (`ListReads.lend`); past it, the oldest go with the rest. */
const LENT_MOST = 256

/** Rows asked of a list read whole: past any list's length. */
const WHOLE_LIST = Number.MAX_SAFE_INTEGER

/** Topic key of a children list: the parent's id, or `null` for the roots. */
function parentOfKey(key: string): string | null {
  return key === 'null' ? null : key
}

/** One read of a list's rows from `at`, as its options read it. */
export function readOf(key: string, at: ListAt, count: number, opts: ListOptions): ChildrenWindowRead {
  return {
    parentId: parentOfKey(key),
    at,
    count,
    ...(opts.orphansOnly === true ? { orphansOnly: true } : {}),
    ...(opts.within !== undefined ? { within: opts.within.map(listsOf) } : {}),
  }
}

/** The reads that bring a list up to date, as its options read it. */
export function readsOfList(key: string, held: HeldList | undefined, opts: ListOptions): ChildrenWindowRead[] {
  const reads: WindowRead[] = opts.whole === true ? [{ at: { index: 0 }, count: WHOLE_LIST }] : readsOf(held ?? NO_HELD, LIST_FIRST_WINDOW)
  return reads.map((r) => readOf(key, r.at, r.count, opts))
}

/** The options of a list's registrations as one: a whole read wins over a window, and every place counts once, in order. */
function merged(all: readonly ListOptions[]): ListOptions {
  const whole = all.some((o) => o.whole === true)
  const orphansOnly = all.some((o) => o.orphansOnly === true)
  const within = [...new Set(all.flatMap((o) => o.within ?? []))]
  return { ...(whole ? { whole } : {}), ...(orphansOnly ? { orphansOnly } : {}), ...(within.length > 0 ? { within } : {}) }
}

/** The options each list on screen is read with, by its registrations. */
export class ListReads {
  private readonly regs = new Map<string, Map<number, ListOptions>>()
  private count = 0
  /** Places lent to lists no hook has registered yet, by key (`lend`). */
  private readonly lent = new Map<string, readonly ListPath[]>()

  /** A list's registration and the options it asks; the function returned takes it away. */
  register(key: string, options: ListOptions): () => void {
    const reg = ++this.count
    this.lent.delete(key)
    let regs = this.regs.get(key)
    if (regs === undefined) this.regs.set(key, (regs = new Map<number, ListOptions>()))
    regs.set(reg, options)
    return () => {
      const own = this.regs.get(key)
      own?.delete(reg)
      if (own?.size === 0) this.regs.delete(key)
    }
  }

  /**
   * How a list is read, over all its registrations: a whole read winning
   * over a window, which it holds, and every place it shows, in the order
   * registered. A list no hook registered reads at the places lent to it.
   */
  optsOf(key: string): ListOptions {
    const regs = this.regs.get(key)
    if (regs === undefined) {
      const lent = this.lent.get(key)
      return lent === undefined ? {} : { within: lent }
    }
    return merged([...regs.values()])
  }

  /** The lists above each list registered, over all its places: what a filter's change reads again (`land-changes.ts`). */
  under(): Map<string, ReadonlySet<string>> {
    const out = new Map<string, ReadonlySet<string>>()
    for (const key of this.regs.keys()) {
      const above = new Set<string>()
      for (const place of this.optsOf(key).within ?? []) for (const list of listsOf(place)) if (list !== key) above.add(list)
      out.set(key, above)
    }
    return out
  }

  /** The places a row's own list takes from the list that shows the row, for a read made before that list mounts. */
  placesUnder(parentKey: string, blockId: string): ListPath[] | undefined {
    const places = this.optsOf(parentKey).within
    if (places === undefined) return undefined
    const row = { block: { id: blockId }, placement: { parentId: parentOfKey(parentKey) } }
    return [...new Set(places.map((place) => pathUnder(place, row)))]
  }

  /** Places for a list no hook has registered yet; its own registration replaces them. */
  lend(key: string, places: readonly ListPath[] | undefined): void {
    if (places === undefined || this.regs.has(key)) return
    if (this.lent.size >= LENT_MOST) this.lent.clear()
    this.lent.set(key, places)
  }
}

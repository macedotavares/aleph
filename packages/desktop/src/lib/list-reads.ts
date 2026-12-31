// How each list on screen is read (docs/plans/list-filter-chain.md, Step 3): the
// options its registrations ask, each counted, and the reads that bring it up to
// date. Moved out of `DataVersion`, which holds one `ListReads` and calls it from
// every read it makes of a list.
//
// `list-reads.test.ts` holds the rules: a whole read wins over a window, any
// registration asks for the Library's orphans, a name other than the list's own
// wins, and a registration taken away stops counting.

import { LIST_FIRST_WINDOW, type ChildrenWindowRead, type ListAt } from '@aleph/shared'
import { NO_HELD, readsOf, type HeldList, type WindowRead } from './held-list.js'

/**
 * How a list is read: the Library's orphans alone (its filter,
 * `LibraryFilter`), or every row of it, for a reader that draws from the
 * whole list (the field definitions' pickers).
 */
export interface ListOptions {
  orphansOnly?: boolean
  whole?: boolean
  /** The list the rows show under on screen: its own, or the filtered list above it, which wins where a list shows twice (docs/plans/view-filter.md). */
  within?: string
}

/** Rows asked of a list read whole: past any list's length. */
const WHOLE_LIST = Number.MAX_SAFE_INTEGER

/** Topic key of a children list: the parent's id, or `null` for the roots. */
function parentOfKey(key: string): string | null {
  return key === 'null' ? null : key
}

/** A list's places as a read names them, from the one name the window holds for it (Step 5 takes it away). */
export function placesFor(key: string, within: string): string[][] {
  return within === key ? [[key]] : [[within, key]]
}

/** One read of a list's rows from `at`, as its options read it. */
export function readOf(key: string, at: ListAt, count: number, opts: ListOptions): ChildrenWindowRead {
  return {
    parentId: parentOfKey(key),
    at,
    count,
    ...(opts.orphansOnly === true ? { orphansOnly: true } : {}),
    ...(opts.within !== undefined ? { within: placesFor(key, opts.within) } : {}),
  }
}

/** The reads that bring a list up to date, as its options read it. */
export function readsOfList(key: string, held: HeldList | undefined, opts: ListOptions): ChildrenWindowRead[] {
  const reads: WindowRead[] = opts.whole === true ? [{ at: { index: 0 }, count: WHOLE_LIST }] : readsOf(held ?? NO_HELD, LIST_FIRST_WINDOW)
  return reads.map((r) => readOf(key, r.at, r.count, opts))
}

/** The options each list on screen is read with, by its registrations. */
export class ListReads {
  private readonly regs = new Map<string, Map<number, ListOptions>>()
  private count = 0

  /** A list's registration and the options it asks; the function returned takes it away. */
  register(key: string, options: ListOptions): () => void {
    const reg = ++this.count
    let regs = this.regs.get(key)
    if (regs === undefined) this.regs.set(key, (regs = new Map<number, ListOptions>()))
    regs.set(reg, options)
    return () => {
      const own = this.regs.get(key)
      own?.delete(reg)
      if (own?.size === 0) this.regs.delete(key)
    }
  }

  /** How a list is read, over all its registrations: a whole read winning over a window, which it holds. */
  optsOf(key: string): ListOptions {
    const regs = this.regs.get(key)
    if (regs === undefined) return {}
    let whole = false
    let orphansOnly = false
    let within: string | undefined
    for (const o of regs.values()) {
      if (o.whole === true) whole = true
      if (o.orphansOnly === true) orphansOnly = true
      if (o.within !== undefined && (within === undefined || o.within !== key)) within = o.within
    }
    return { ...(whole ? { whole } : {}), ...(orphansOnly ? { orphansOnly } : {}), ...(within !== undefined ? { within } : {}) }
  }
}

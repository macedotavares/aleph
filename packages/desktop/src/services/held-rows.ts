// The rows added by hand on the pages open in this window
// (macedotavares/aleph-backlog#2153), which stay where they were made in a
// list a view sorts, groups or filters until their page is next opened. Kept
// here and nowhere else: every read of a list sends them, and the main
// process puts them in their gaps (`list-held.ts`), as an edit made at the
// key does in the lists on screen (`lib/viewed-landing.ts`).

import {
  holdRows,
  listKey,
  type BlockView,
  type BlockWithPlacement,
  type ChildrenWindowRead,
  type HeldRows,
  type HeldRun,
  type ListPlacing,
  type ListWindow,
  type MadeBeside,
  type SetFieldRequest,
} from '@aleph/shared'

const held = new Map<string, HeldRows>()

/** What placed each list as its page last read it; null for a list in your order, whole. */
const placings = new Map<string, ListPlacing | null>()

/** An open page: the lists it has shown, each with whether its reads name the list they show under. */
export interface OpenPage {
  id: string
  lists: Map<string, boolean>
}

const pages = new Set<OpenPage>()

/** Set while a page about to open is read (`asOpened`). */
let opening = false

const same = (a: ListPlacing, b: ListPlacing): boolean => a.view === b.view && a.filter === b.filter

/** The field a list's view groups by, as its read said. */
function groupedBy(placing: ListPlacing | null | undefined): string | null {
  return placing?.view == null ? null : (JSON.parse(placing.view) as BlockView).groupPropertyId
}

export const heldRows = {
  runsOf: (key: string): readonly HeldRun[] => held.get(key)?.runs ?? [],

  /** The list's runs with `ids` made beside a row of it; null where nothing but your order places its rows. */
  planned(key: string, ids: readonly string[], beside: MadeBeside, shown: readonly BlockWithPlacement[]): HeldRun[] | null {
    if (ids.length === 0 || placings.get(key) === null) return null
    return holdRows(heldRows.runsOf(key), ids, beside, shown)
  },

  keep(key: string, runs: readonly HeldRun[]): void {
    held.set(key, { parentId: key, placing: held.get(key)?.placing ?? placings.get(key) ?? null, runs })
  },

  /** Rows added beside a row of a list, which stay there; the group's value they take, where the list groups. */
  hold(parentId: string | null, ids: readonly string[], beside: MadeBeside, shown: readonly BlockWithPlacement[] | undefined): SetFieldRequest | null {
    const key = listKey(parentId)
    const runs = heldRows.planned(key, ids, beside, shown ?? [])
    if (runs === null) return null
    heldRows.keep(key, runs)
    return heldRows.groupTaken(key, ids, runs)
  },

  /** What gives `ids` the value of the group their run stands in; null in a list with no groups, and among its rows with no value. */
  groupTaken(key: string, ids: readonly string[], runs: readonly HeldRun[]): SetFieldRequest | null {
    const propertyId = groupedBy(placings.get(key))
    const run = runs.find((r) => r.ids.some((id) => ids.includes(id)))
    if (propertyId === null || run?.group == null || run.group.key === '') return null
    const like = [...run.above, ...run.below, ...run.ids.filter((id) => !ids.includes(id))]
    return { propertyId, blockIds: [...ids], value: '', refBlockId: null, group: { key: run.group.key, like } }
  },

  /** A row that is another block now, in its place: a clone made a wrapper, a wrapper a clone again. */
  swapped(was: string, now: string): void {
    for (const [key, list] of held) {
      if (!list.runs.some((run) => run.ids.includes(was) && !run.ids.includes(now))) continue
      held.set(key, { ...list, runs: list.runs.map((run) => ({ ...run, ids: run.ids.flatMap((id) => (id === was ? [was, now] : [id])) })) })
    }
  },

  /** What a read of lists sends. */
  sent(): HeldRows[] {
    return opening ? [] : [...held.values()]
  },

  /**
   * A page about to open is read as it will open, with no row held: the page
   * open now lets its own go as it closes. With more pages open, one of them
   * may show the same lists, and they are read as they stand.
   */
  asOpened<T>(read: () => T): T {
    opening = pages.size <= 1
    try {
      return read()
    } finally {
      opening = false
    }
  },

  /** What a read answered: a list placed otherwise than as its rows were held lets them go. A read that names no list it shows under speaks for a list only where its page reads it so. */
  heard(reads: readonly ChildrenWindowRead[], windows: readonly ListWindow[]): void {
    reads.forEach((read, i) => {
      const window = windows[i]
      const key = listKey(read.parentId)
      if (window === undefined || (read.within === undefined && ![...pages].some((page) => page.lists.get(key) === false))) return
      const placing = window.placing ?? null
      placings.set(key, placing)
      const own = held.get(key)
      if (own === undefined) return
      if (placing === null || (own.placing !== null && !same(own.placing, placing))) held.delete(key)
      else if (own.placing === null) held.set(key, { ...own, placing })
    })
  },

  /** A list's view was set here: its rows, and those of the lists its filter showed, take the places it gives. */
  viewSet(parentId: string): void {
    placings.delete(parentId)
    for (const [key, list] of held) if (key === parentId || list.placing?.filter?.startsWith(`${parentId} `) === true) held.delete(key)
  },

  open(page: OpenPage): void {
    pages.add(page)
  },

  /** A page closed: the lists no open page has shown let their rows go. Their keys, for those still on screen to be read again. */
  close(page: OpenPage): string[] {
    pages.delete(page)
    const gone = [...held.keys()].filter((key) => ![...pages].some((other) => other.lists.has(key)))
    for (const key of gone) held.delete(key)
    return gone
  },
}

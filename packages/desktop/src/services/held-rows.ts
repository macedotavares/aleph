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
  type OutlineOp,
  type SetFieldRequest,
} from '@aleph/shared'
import { byRank, madeUnderParent } from '../lib/viewed-landing.js'

/** Rows an edit brings into a list, which stay beside a row of it. */
export interface HeldAt {
  /** The list, by its key. */
  list: string
  beside: MadeBeside
  /** The rows, by block; every row the edit makes or brings there when left out. */
  ids?: readonly string[]
  /** The list's view, for one no page has read yet: a closed row's. */
  view?: BlockView | null
}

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

/** The field a list groups by: as its read said, or by its own view where no page has read it. */
function groupedBy(key: string, view: BlockView | null | undefined): string | null {
  const placing = placings.get(key)
  if (placing == null) return view?.groupPropertyId ?? null
  return placing.view === null ? null : (JSON.parse(placing.view) as BlockView).groupPropertyId
}

export const heldRows = {
  runsOf: (key: string): readonly HeldRun[] => held.get(key)?.runs ?? [],

  /** The list's runs with `ids` made beside a row of it; null where nothing but your order places its rows. */
  planned(
    { list, beside, ids = [], view }: HeldAt,
    shown: readonly BlockWithPlacement[] | undefined,
    runs: readonly HeldRun[] = heldRows.runsOf(list),
  ): HeldRun[] | null {
    if (ids.length === 0 || (placings.get(list) === null && view == null)) return null
    return holdRows(runs, ids, beside, byRank(shown ?? []))
  },

  /** What an edit made at the key holds: each list's runs with its rows in them, and the values of the groups they stand in. */
  plannedFor(
    holds: readonly HeldAt[],
    ops: readonly OutlineOp[],
    shownOf: (key: string) => readonly BlockWithPlacement[] | undefined,
  ): { runs: Map<string, HeldRun[]>; taken: SetFieldRequest[] } {
    const out = { runs: new Map<string, HeldRun[]>(), taken: [] as SetFieldRequest[] }
    for (const { list, beside, view = null, ids = madeUnderParent(ops, list) } of holds) {
      const runs = heldRows.planned({ list, beside, ids, view }, shownOf(list), out.runs.get(list))
      if (runs === null) continue
      out.runs.set(list, runs)
      const taken = heldRows.groupTaken(list, ids, runs, view)
      if (taken !== null) out.taken.push(taken)
    }
    return out
  },

  keep(key: string, runs: readonly HeldRun[]): void {
    held.set(key, { parentId: key, placing: held.get(key)?.placing ?? placings.get(key) ?? null, runs })
  },

  /** Rows added beside a row of a list, which stay there; the group's value they take, where the list groups. */
  hold(rows: HeldAt, shown: readonly BlockWithPlacement[] | undefined): SetFieldRequest | null {
    const { list, ids = [], view } = rows
    const runs = heldRows.planned(rows, shown)
    if (runs === null) return null
    heldRows.keep(list, runs)
    return heldRows.groupTaken(list, ids, runs, view)
  },

  /** What gives `ids` the value of the group their run stands in; null in a list with no groups, and among its rows with no value. */
  groupTaken(key: string, ids: readonly string[], runs: readonly HeldRun[], view?: BlockView | null): SetFieldRequest | null {
    const propertyId = groupedBy(key, view)
    const run = runs.find((r) => r.ids.some((id) => ids.includes(id)))
    if (propertyId === null || run?.group == null || run.group.key === '') return null
    const like = [...run.above, ...run.below, ...run.ids.filter((id) => !ids.includes(id))]
    return { propertyId, blockIds: [...ids], value: '', refBlockId: null, group: { key: run.group.key, like } }
  },

  /** A row that is another block now, in its place: a clone made a wrapper, a wrapper a clone again. */
  swapped(was: string, now: string): void {
    const both = (ids: readonly string[]) => (ids.includes(now) ? ids : ids.flatMap((id) => (id === was ? [was, now] : [id])))
    for (const [key, list] of held) {
      if (!list.runs.some((run) => [...run.ids, ...run.above, ...run.below].includes(was))) continue
      held.set(key, { ...list, runs: list.runs.map((run) => ({ ...run, ids: both(run.ids), above: both(run.above), below: both(run.below) })) })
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

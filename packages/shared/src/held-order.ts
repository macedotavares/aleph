// Where rows added by hand show in a list a view sorts or groups
// (macedotavares/aleph-backlog#2153): in the gap they were made in, whatever
// the view says about them, while the rest of the list keeps the view's order.
//
// One rule, and both sides call it: the main process as it reads the list
// (`list-window.ts`), so a long list's windows and indexes agree, and the
// window as it lands an edit at the key. A run's gap is told by the older
// rows shown around it when it was made. The list may sort again while the
// page stays open, so the gap taken is the one that keeps the most of them on
// their side; at a tie, the one beside the row the run was made beside.

import type { BlockWithPlacement } from './types/block.js'
import type { HeldRun } from './types/held-rows.js'
import type { ViewGroup, ViewPlace } from './types/view.js'

/** How many older rows on each side a run remembers. */
export const HELD_NEIGHBOURS = 5

/** A list in its view's order, as the rule reads it: only the rows the runs name are asked for. */
export interface NaturalOrder {
  length: number
  /** The index of each row the runs name that is in the list, by its block. */
  indexes: ReadonlyMap<string, number>
  /** The group of the row at an index; null where the list groups none. */
  groupAt: (index: number) => ViewGroup | null
}

/** A stretch of the list as shown: rows as the view orders them, from one index up to another, or rows held. */
export type OrderPart = { from: number; to: number } | { held: readonly string[]; group: ViewGroup | null }

/** The row a new one is made beside, by block: after it, before it, or at an end of the list. */
export type MadeBeside = { after: string } | { before: string } | { end: 'first' | 'last' }

/**
 * The runs of a list with `ids` made beside a row, `shown` being the list as
 * it shows them. A row made beside one that is held joins its run, and so does
 * one made in a gap a run stands in: added rows stay in the order made.
 */
export function holdRows(runs: readonly HeldRun[], ids: readonly string[], beside: MadeBeside, shown: readonly BlockWithPlacement[]): HeldRun[] {
  const fresh = new Set(ids)
  const list = shown.filter((row) => !fresh.has(row.block.id))
  // One held already, dropped again elsewhere in the list, leaves where it was.
  const others = runs.map((run) => ({ ...run, ids: run.ids.filter((id) => !fresh.has(id)) })).filter((run) => run.ids.length > 0)
  const at = gapBeside(list, beside)
  const joined = joinedRun(others, ids, at)
  if (joined !== null) return joined
  const run = newRun(list, ids, at, new Set(others.flatMap((other) => other.ids)))
  // The runs stand in the order shown, which two in one gap keep.
  const place = new Map(list.map((row, i) => [row.block.id, i]))
  const next = others.findIndex((other) => (place.get(other.ids.find((id) => place.has(id)) ?? '') ?? -1) >= at.gap)
  if (next !== -1) return [...others.slice(0, next), run, ...others.slice(next)]
  // With none in sight below it, one made after a row comes before any past the window's edge, which stand further from it.
  return at.side === 'after' ? [run, ...others] : [...others, run]
}

/** Where rows are made in a list: before the row at an index, beside a named row or at an end. */
interface Gap {
  gap: number
  side: HeldRun['side']
  /** The row it is beside, by block, which the list may not hold; none at an end. */
  named: string | undefined
  upper: BlockWithPlacement | undefined
  lower: BlockWithPlacement | undefined
  /** The row on its side, whose group it is in. */
  from: BlockWithPlacement | undefined
}

function gapBeside(list: readonly BlockWithPlacement[], beside: MadeBeside): Gap {
  const inGap = (gap: number, side: HeldRun['side'], named?: string): Gap => {
    const [upper, lower] = [list[gap - 1], list[gap]]
    return { gap, side, named, upper, lower, from: side === 'after' ? upper : lower }
  }
  if ('end' in beside) return beside.end === 'first' ? inGap(0, 'before') : inGap(list.length, 'after')
  if ('after' in beside) return inGap(list.findIndex((row) => row.block.id === beside.after) + 1, 'after', beside.after)
  const at = list.findIndex((row) => row.block.id === beside.before)
  return inGap(at === -1 ? list.length : at, 'before', beside.before)
}

const inGroupOf =
  (from: BlockWithPlacement | undefined) =>
  (row: BlockWithPlacement): boolean =>
    row.view?.group?.key === from?.view?.group?.key

/** The runs with `ids` in the one that holds a row they are made beside, in its group; null when none does. */
function joinedRun(runs: readonly HeldRun[], ids: readonly string[], { side, named, upper, lower, from }: Gap): HeldRun[] | null {
  const inGroup = inGroupOf(from)
  const besideRow = (names: 'above' | 'below', row: BlockWithPlacement | undefined): readonly string[] => {
    const made = runs.filter((run) => row !== undefined && run.side === side && run[names][0] === row.block.id && run.group?.key === row.view?.group?.key)
    return (side === 'after' ? made[0] : made.at(-1))?.ids ?? []
  }
  const near: Array<[id: string | undefined, step: 0 | 1]> = [
    [named, side === 'after' ? 1 : 0],
    [upper !== undefined && inGroup(upper) ? upper.block.id : undefined, 1],
    [lower !== undefined && inGroup(lower) ? lower.block.id : undefined, 0],
    // At the edge of the rows a window holds, a run past it made beside the same row.
    side === 'after'
      ? [lower === undefined ? besideRow('above', upper)[0] : undefined, 0]
      : [upper === undefined ? besideRow('below', lower).at(-1) : undefined, 1],
  ]
  for (const [id, step] of near) {
    const run = id === undefined ? undefined : runs.find((other) => other.ids.includes(id))
    if (id === undefined || run === undefined) continue
    const i = run.ids.indexOf(id) + step
    const grown = { ...run, ids: [...run.ids.slice(0, i), ...ids, ...run.ids.slice(i)] }
    return runs.map((other) => (other === run ? grown : other))
  }
  return null
}

/** A run of its own: the older rows around it, of its group; the row it is beside alone where the list doesn't hold it. */
function newRun(list: readonly BlockWithPlacement[], ids: readonly string[], { gap, side, named, from }: Gap, held: ReadonlySet<string>): HeldRun {
  if (from === undefined && named !== undefined) return { ids: [...ids], above: side === 'after' ? [named] : [], below: side === 'before' ? [named] : [], side }
  const inGroup = inGroupOf(from)
  const nearest = (rows: readonly BlockWithPlacement[]) =>
    rows
      .filter((row) => inGroup(row) && !held.has(row.block.id))
      .slice(0, HELD_NEIGHBOURS)
      .map((row) => row.block.id)
  return {
    ids: [...ids],
    above: nearest(list.slice(0, gap).reverse()),
    below: nearest(list.slice(gap)),
    side,
    ...(from === undefined ? {} : { group: from.view?.group ?? null }),
  }
}

/** Every row the runs name: those they hold and those around them. */
export function namedByRuns(runs: readonly HeldRun[]): Set<string> {
  return new Set(runs.flatMap((run) => [...run.ids, ...run.above, ...run.below]))
}

/** The list as shown: the view's order, each run in its gap. */
export function heldParts(list: NaturalOrder, runs: readonly HeldRun[]): OrderPart[] {
  const placed = runs.flatMap((run) => {
    const ids = run.ids.filter((id) => list.indexes.has(id))
    return ids.length === 0 ? [] : [{ run, ids }]
  })
  const held = new Set(placed.flatMap(({ ids }) => ids).map((id) => list.indexes.get(id)))
  // Every gap is told by the row after it the view places, so two runs in one gap name the same.
  const settled = (gap: number): number => {
    let at = gap
    while (held.has(at)) at++
    return at
  }
  const inGap = new Map<number, Array<{ part: OrderPart; near: number }>>()
  for (const { run, ids } of placed) {
    const group = run.group === undefined ? list.groupAt(list.indexes.get(ids[0] ?? '') ?? 0) : run.group
    const gap = settled(gapOf(list, run, ids, group))
    const parts = inGap.get(gap) ?? []
    parts.push({ part: { held: ids, group }, near: nearInGap(list, run, group, gap, held) })
    inGap.set(gap, parts)
  }
  const out: OrderPart[] = []
  let from = 0
  const cutTo = (to: number) => {
    if (to > from) out.push({ from, to })
  }
  for (const at of [...new Set([...held, ...inGap.keys()])].filter((i): i is number => i !== undefined).sort((a, b) => a - b)) {
    cutTo(at)
    out.push(...(inGap.get(at) ?? []).sort((a, b) => a.near - b.near).map(({ part }) => part))
    from = held.has(at) ? at + 1 : at
  }
  cutTo(list.length)
  return out
}

/**
 * Where a run stands among those in one gap: with the group above before the
 * one below, then one made right after the row above first, one made right
 * before the row below last, and the rest between, in the runs' order.
 */
function nearInGap(list: NaturalOrder, run: HeldRun, group: ViewGroup | null, gap: number, held: ReadonlySet<number | undefined>): number {
  let above = gap - 1
  while (held.has(above)) above--
  const ofUpper = above >= 0 && list.groupAt(above)?.key === group?.key
  const ofLower = gap < list.length && list.groupAt(gap)?.key === group?.key
  const beside = list.indexes.get((run.side === 'after' ? run.above : run.below)[0] ?? '')
  const near = run.side === 'after' && beside === above ? 0 : run.side === 'before' && beside === gap ? 2 : 1
  return (ofUpper && !ofLower ? 0 : ofLower && !ofUpper ? 6 : 3) + near
}

/** The index a run goes before: the gap that keeps the most of its older neighbours on their side. */
function gapOf(list: NaturalOrder, run: HeldRun, ids: readonly string[], group: ViewGroup | null): number {
  const standing = (names: readonly string[]) =>
    names.flatMap((id) => {
      const at = list.indexes.get(id)
      return at !== undefined && (list.groupAt(at)?.key ?? null) === (group?.key ?? null) ? [at] : []
    })
  const above = standing(run.above)
  const below = standing(run.below)
  const own = list.indexes.get(ids[0] ?? '') ?? 0
  const beside = run.side === 'after' ? above[0] : below[0]
  const first = beside === undefined ? undefined : run.side === 'after' ? beside + 1 : beside
  const gaps = new Set([...(first === undefined ? [] : [first]), ...above.map((i) => i + 1), ...below, ...above, ...below.map((i) => i + 1)])
  let best = own
  let fewest = Infinity
  for (const gap of gaps) {
    const wrong = above.filter((i) => i >= gap).length + below.filter((i) => i < gap).length
    if (wrong < fewest) {
      best = gap
      fewest = wrong
    }
  }
  if (gaps.size > 0) return best
  // None of them is left, or the list was not read: an end of it when it groups none, else where the view puts the row.
  if (group !== null || run.above.length + run.below.length > 0) return own
  return run.side === 'before' ? 0 : list.length
}

/** Rows in their view's order, each run in its gap: `viewPlaces` gives them their places again. */
export function withHeldRows<T extends BlockWithPlacement>(rows: readonly T[], runs: readonly HeldRun[]): T[] {
  if (runs.length === 0) return [...rows]
  const byId = new Map(rows.map((row, i) => [row.block.id, i]))
  const parts = heldParts({ length: rows.length, indexes: byId, groupAt: (i) => rows[i]?.view?.group ?? null }, runs)
  return parts.flatMap((part) => {
    if ('from' in part) return rows.slice(part.from, part.to)
    return part.held.flatMap((id) => {
      const row = rows[byId.get(id) ?? -1]
      if (row === undefined) return []
      return [{ ...row, view: { rank: 0, sorted: false, ...row.view, group: part.group } }]
    })
  })
}

/**
 * Rows of a list a view orders, given the places they stand in now: their
 * ranks from `start` on, a group's head before its first row, and where each
 * stands in its group in a numbered list. The first row of a window that
 * starts inside the list keeps what its read said of it.
 */
export function viewPlaces<T extends BlockWithPlacement>(rows: readonly T[], start = 0): T[] {
  const sorted = rows.some((row) => row.view?.sorted === true)
  const counted = rows.some((row) => row.view?.groupAt !== undefined)
  let before: ViewPlace | undefined
  return rows.map((row, i) => {
    const group = row.view?.group ?? null
    const { headed, at } = i === 0 && start > 0 ? whereWindowStarts(row, rows[1]) : inItsGroup(group, before)
    const { headed: _headed, groupAt: _groupAt, ...extras } = row.view ?? {}
    const view: ViewPlace = {
      ...extras,
      rank: start + i,
      group,
      sorted,
      ...(headed ? { headed: true as const } : {}),
      ...(counted && group !== null ? { groupAt: at } : {}),
    }
    before = view
    return same(row.view, view) ? row : { ...row, view }
  })
}

/** A row after another: at its group's head when the one before is in another. */
function inItsGroup(group: ViewGroup | null, before: ViewPlace | undefined): { headed: boolean; at: number } {
  const headed = group !== null && before?.group?.key !== group.key
  return { headed, at: headed ? 0 : (before?.groupAt ?? 0) + 1 }
}

/** The first row of a window that starts inside a list: as its read said, or, for one made there, as the row it was made before was. */
function whereWindowStarts(row: BlockWithPlacement, next: BlockWithPlacement | undefined): { headed: boolean; at: number } {
  const was = next?.view?.group?.key === row.view?.group?.key ? next?.view : undefined
  const headed = row.view?.headed === true || was?.headed === true
  return { headed, at: headed ? 0 : (row.view?.groupAt ?? was?.groupAt ?? 0) }
}

function same(a: ViewPlace | undefined, b: ViewPlace): boolean {
  return a?.rank === b.rank && a.group?.key === b.group?.key && a.sorted === b.sorted && a.headed === b.headed && a.groupAt === b.groupAt
}

// The rows a window holds where they were made (macedotavares/aleph-backlog#2153),
// as the lists' reads take them: each run in its gap of a list a view orders
// (`held-order.ts` in `@aleph/shared`), and shown in a filtered list whatever
// its filter says of them. The window sends them with every read; nothing
// here is kept.

import {
  heldParts,
  namedByRuns,
  type BlockView,
  type BlockWithPlacement,
  type HeldRows,
  type HeldRun,
  type ListPlacing,
  type OrderPart,
  type ViewGroup,
} from '@aleph/shared'
import type { Ctx, KeptFilterView, KeptOrder } from './context.js'
import { statement } from '../db/statements.js'

/** What places a list's rows on screen: its view when it orders them, and the filter it shows under; null for your order, whole. */
export function placingOf(view: BlockView | null, ordered: boolean, filter: Pick<KeptFilterView, 'list' | 'query'> | null): ListPlacing | null {
  if (!ordered && filter === null) return null
  return { view: ordered ? JSON.stringify(view) : null, filter: filterText(filter) }
}

function filterText(filter: Pick<KeptFilterView, 'list' | 'query'> | null): string | null {
  return filter === null ? null : `${filter.list} ${filter.query}`
}

/** The runs held in `parentId`'s list, unless they were held under another view or filter. */
export function runsIn(held: readonly HeldRows[], parentId: string | null, placing: ListPlacing | null): readonly HeldRun[] {
  const own = held.find((h) => h.parentId === parentId)
  if (own === undefined || placing === null) return []
  return own.placing === null || (own.placing.view === placing.view && own.placing.filter === placing.filter) ? own.runs : []
}

/**
 * The rows `filter` shows under each block, with those the window holds in
 * the lists it shows, each under its parents up to the filtered list.
 */
export function shownWithHeld(ctx: Ctx, filter: KeptFilterView, held: readonly HeldRows[]): ReadonlyMap<string, readonly string[]> {
  const text = filterText(filter)
  const here = held.filter((h) => h.placing === null || h.placing.filter === text)
  if (here.length === 0) return filter.shownIn
  const out = new Map<string, readonly string[]>(filter.shownIn)
  const add = (id: string): void => {
    const row = filter.rows.get(id)
    if (row === undefined) return
    const list = out.get(row.parentBlock) ?? []
    if (list.includes(id)) return
    out.set(row.parentBlock, [...list, id])
    for (const parent of row.parents) if (parent !== null) add(parent)
  }
  for (const { parentId, runs } of here) {
    const blocks = JSON.stringify(runs.flatMap((run) => run.ids))
    const rows = statement(ctx.db, 'SELECT id FROM placements WHERE parent_id = ? AND block_id IN (SELECT value FROM json_each(?))', { pluck: true })
    for (const id of rows.all(parentId, blocks) as string[]) add(id)
  }
  return out
}

/**
 * The positions around each of `rows` in the file that none of them holds,
 * and the list's first and last: in a list a view orders the rows shown
 * beside a row are rarely its neighbours there, and the window works out from
 * these where a row made beside it goes (`lib/file-order.ts`). The first and
 * the last are each one step from an end of the index: `position > ''`, true
 * of every row, has the plan say so (`statement-scans.test.ts`).
 */
export function positionsAround(ctx: Ctx, parentId: string, rows: readonly BlockWithPlacement[]): string[] {
  const found = statement(
    ctx.db,
    `SELECT (SELECT position FROM placements WHERE parent_id = p.parent_id AND position < p.position ORDER BY position DESC LIMIT 1),
            (SELECT position FROM placements WHERE parent_id = p.parent_id AND position > p.position ORDER BY position LIMIT 1)
       FROM json_each(?) j JOIN placements p ON p.id = j.value
     UNION ALL SELECT MIN(position), NULL FROM placements WHERE parent_id = ? AND position > ''
     UNION ALL SELECT MAX(position), NULL FROM placements WHERE parent_id = ? AND position > ''`,
    { raw: true },
  ).all(JSON.stringify(rows.map((row) => row.placement.id)), parentId, parentId) as Array<[string | null, string | null]>
  const around = new Set(found.flat().filter((position): position is string => position !== null))
  for (const row of rows) around.delete(row.placement.position)
  return [...around].sort()
}

/** A row of the list as shown: its index in the kept order, and its group. */
interface Shown {
  at: number
  group: ViewGroup | null
}

/** A kept order with each run in its gap, read as the kept order is. */
export function keptWithHeld(kept: KeptOrder, runs: readonly HeldRun[]): KeptOrder {
  if (runs.length === 0) return kept
  const indexes = kept.places(namedByRuns(runs))
  const groupAt = (index: number): ViewGroup | null => kept.window(index, 1)[0]?.group ?? null
  const parts = heldParts({ length: kept.length, indexes, groupAt }, runs)
  const sizeOf = (part: OrderPart) => ('from' in part ? part.to - part.from : part.held.length)
  /** The parts with rows from `start` to `end`, each cut to them. */
  const cut = (start: number, end: number): OrderPart[] => {
    const out: OrderPart[] = []
    let at = 0
    for (const part of parts) {
      const from = Math.max(0, start - at)
      const to = Math.min(sizeOf(part), end - at)
      if (to > from) out.push('from' in part ? { from: part.from + from, to: part.from + to } : { held: part.held.slice(from, to), group: part.group })
      at += sizeOf(part)
    }
    return out
  }
  const shownAt = (index: number): Shown | undefined => {
    const [part] = cut(index, index + 1)
    if (part === undefined) return undefined
    return 'from' in part ? { at: part.from, group: groupAt(part.from) } : { at: indexes.get(part.held[0] ?? '') ?? 0, group: part.group }
  }
  const shownIndex = (index: number): number => {
    let at = 0
    for (const part of parts) {
      if ('from' in part && index >= part.from && index < part.to) return at + index - part.from
      const held = 'from' in part ? -1 : part.held.findIndex((id) => indexes.get(id) === index)
      if (held !== -1) return at + held
      at += sizeOf(part)
    }
    return -1
  }
  return {
    length: kept.length,
    indexOf: (id, byBlock) => {
      const index = kept.indexOf(id, byBlock)
      return index === -1 ? -1 : shownIndex(index)
    },
    places: (blocks) => new Map([...kept.places(blocks)].map(([id, index]) => [id, shownIndex(index)])),
    window: (start, count) => {
      const from = Math.max(0, start)
      let before = from > 0 ? shownAt(from - 1)?.group : undefined
      const rows = cut(from, from + Math.max(0, count)).flatMap((part) =>
        'from' in part
          ? kept.window(part.from, part.to - part.from).map(({ placement, group }) => ({ placement, group }))
          : part.held.flatMap((id) => kept.window(indexes.get(id) ?? 0, 1).map(({ placement }) => ({ placement, group: part.group }))),
      )
      return rows.map((row) => {
        const headed = row.group !== null && before?.key !== row.group.key
        before = row.group
        return { ...row, headed }
      })
    },
    blocks: (start, end) => cut(start, end).flatMap((part) => ('from' in part ? kept.blocks(part.from, part.to) : [...part.held])),
    groupStart: (index) => {
      const here = shownAt(index)
      const key = here?.group?.key
      // A group's rows stand together: the first of them by halving.
      let lo = 0
      let hi = index
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (shownAt(mid)?.group?.key === key) hi = mid
        else lo = mid + 1
      }
      return lo
    },
  }
}

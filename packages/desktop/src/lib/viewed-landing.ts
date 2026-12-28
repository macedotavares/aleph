// An edit made at the key, in the lists a view sorts or groups (backlog
// #2153): `applyOutlineOps` puts a row where its position says, which is your
// order, and here each such list goes back to its view's order as the window
// last read it, the rows held where they were made in their gaps, by the rule
// the main process reads the list by (`held-order.ts` in `@aleph/shared`).

import { listKey, present, rowWithText, viewPlaces, withHeldRows, type BlockWithPlacement, type HeldRun, type OutlineOp } from '@aleph/shared'
import type { HeldList } from './held-list.js'

type Lists = ReadonlyMap<string, readonly BlockWithPlacement[]>

/**
 * `changed`, the lists `ops` leave, each a view orders put in its order.
 * `before`: the lists as they stood. `whole`: lists that come as the main
 * process orders them, for their held rows alone to be placed.
 */
export function landViewed(
  changed: Map<string, BlockWithPlacement[]>,
  before: Lists,
  ops: readonly OutlineOp[],
  runsOf: (key: string) => readonly HeldRun[],
  whole: Lists = new Map(),
): Map<string, BlockWithPlacement[]> {
  const out = withoutTheirOldPlaces(changed, ops, whole)
  // A text written shows at once where the row stands; the list's read sorts it.
  for (const op of ops) {
    if (op.kind !== 'text') continue
    for (const [key, rows] of new Map([...before, ...out])) {
      if (rows.some((row) => row.block.id === op.blockId && row.view !== undefined))
        out.set(
          key,
          rows.map((row) => (row.block.id === op.blockId ? rowWithText(row, op) : row)),
        )
    }
  }
  for (const [key, rows] of out) {
    if (!rows.some((row) => row.view !== undefined)) continue
    const ordered = whole.get(key)
    out.set(
      key,
      ordered === undefined ? asTheyStood(rows, byRank(before.get(key) ?? []), runsOf(key)) : withHeldRows(inOrderOf(rows, byRank(ordered)), runsOf(key)),
    )
  }
  return out
}

/** A row brought from another list leaves there what that list's view said of it. */
function withoutTheirOldPlaces(changed: Lists, ops: readonly OutlineOp[], whole: Lists): Map<string, BlockWithPlacement[]> {
  const brought = new Set(ops.flatMap((op) => (op.kind === 'move' && op.from.parentId !== op.to.parentId ? [op.placementId] : [])))
  const unplaced = (row: BlockWithPlacement): BlockWithPlacement => {
    if (!brought.has(row.placement.id) || row.view === undefined) return row
    const { view: _there, ...plain } = row
    return plain
  }
  return new Map([...changed].map(([key, rows]) => [key, whole.has(key) ? [...rows] : rows.map(unplaced)]))
}

/** A list as its view shows it: one read whole comes in the file's order, each row with its rank. */
export function byRank(rows: readonly BlockWithPlacement[]): BlockWithPlacement[] {
  return rows
    .map((row, i) => [row.view?.rank ?? i, row] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, row]) => row)
}

/** `rows` in the order of `was`, the ones it has not where the view last had them; a row new to the view last. */
function inOrderOf(rows: readonly BlockWithPlacement[], was: readonly BlockWithPlacement[]): BlockWithPlacement[] {
  const stood = new Map(was.map((row, i) => [row.placement.id, i]))
  const at = (row: BlockWithPlacement): number => {
    const index = stood.get(row.placement.id)
    if (index !== undefined) return index
    // A row brought back goes before the row at the rank it had.
    const rank = row.view?.rank
    const next = rank === undefined ? -1 : was.findIndex((other) => (other.view?.rank ?? 0) >= rank)
    return next === -1 ? was.length : next - 0.5
  }
  return rows
    .map((row) => [at(row), row] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, row]) => row)
}

/**
 * `rows` with every one `was` showed left where it stood, and the held ones
 * that come in beside the rows of their run, or in its gap. The window may
 * hold part of a long list, whose rows alone can't tell where a run whose
 * neighbours are past them stands.
 */
function asTheyStood(rows: readonly BlockWithPlacement[], was: readonly BlockWithPlacement[], runs: readonly HeldRun[]): BlockWithPlacement[] {
  const stood = new Set(was.map((row) => row.placement.id))
  const coming = new Map(rows.filter((row) => !stood.has(row.placement.id)).map((row) => [row.block.id, row]))
  const holding = runs.filter((run) => run.ids.some((id) => coming.has(id)))
  const comesHeld = new Set(holding.flatMap((run) => run.ids.filter((id) => coming.has(id))))
  let out = inOrderOf(rows, was).filter((row) => !comesHeld.has(row.block.id))
  for (const run of holding) {
    const own = run.ids.flatMap((id) => coming.get(id) ?? [])
    const near = (ids: readonly string[]) => out.find((row) => row.block.id === ids.find((id) => out.some((other) => other.block.id === id)))
    if (near(run.ids) === undefined) {
      out = withHeldRows([...out, ...own], [run])
      continue
    }
    for (const row of own) {
      const i = run.ids.indexOf(row.block.id)
      const above = near(run.ids.slice(0, i).reverse())
      const beside = above ?? present(near(run.ids.slice(i + 1)))
      const at = out.indexOf(beside) + (above === undefined ? 0 : 1)
      out = [...out.slice(0, at), { ...row, view: { rank: 0, sorted: false, ...row.view, group: beside.view?.group ?? null } }, ...out.slice(at)]
    }
  }
  return out
}

/** A list's rows given their places in its view again, each run of a long one from where it starts. */
export function placedAgain(list: HeldList): HeldList {
  if (!list.rows.some((row) => row.view !== undefined)) return list
  let offset = 0
  const rows = list.runs.flatMap(([start, count]) => {
    const run = list.rows.slice(offset, offset + count)
    offset += count
    return viewPlaces(run, start)
  })
  return { ...list, rows }
}

/** The blocks of the rows `ops` make or bring straight under `parentId`, in their order. */
export function madeUnderParent(ops: readonly OutlineOp[], parentId: string): string[] {
  return ops.flatMap((op) => {
    if (op.kind === 'create') return listKey(op.parentId) === parentId ? [op.blockId] : []
    if (op.kind === 'move') return listKey(op.to.parentId) === parentId ? [op.blockId] : []
    return op.kind === 'copy' ? op.made.filter((m) => m.parentId === parentId).map((m) => m.blockId) : []
  })
}

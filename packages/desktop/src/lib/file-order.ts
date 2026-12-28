// A list as the rules that make a row at the key read it (backlog #2153):
// its rows by their place in the file, whatever a view shows. The rules of
// `@aleph/shared` leave a list a view orders to the main process, since they
// can't say where the view would show the row. A row added by hand shows where
// it was made (`services/held-rows.ts`), so all they need of such a list is
// each row's neighbours in the file, which its read names (`ListWindow.hidden`).

import { listKey, madeRow, viewLayout, type Block, type BlockWithPlacement, type KeyEdit, type MadeBeside, type NewRowPlace } from '@aleph/shared'
import type { HeldAt } from '../services/held-rows.js'

/** A row with nothing a view says of it. */
export function plainRow(row: BlockWithPlacement): BlockWithPlacement {
  const { view: _place, ...rest } = row
  return { ...rest, block: plainBlock(row.block) }
}

/** A block without the view its list has, unless it lays the list out as tabs or cards. */
export function plainBlock(block: Block): Block {
  const { view, ...plain } = block
  return view != null && viewLayout(view) !== 'outline' ? block : plain
}

/** The positions a row made right before or right after another goes between, in a list as `inFile` gives it. */
export function gapAt(list: readonly BlockWithPlacement[], row: BlockWithPlacement, side: 'before' | 'after'): { lower: string | null; upper: string | null } {
  const at = row.placement.position
  const positions = list.map((other) => other.placement.position).sort()
  return side === 'before' ? { lower: positions.filter((p) => p < at).at(-1) ?? null, upper: at } : { lower: at, upper: positions.find((p) => p > at) ?? null }
}

/** The rows a window holds of a list and, at the positions it knows other rows of the list to stand at (`hidden`), rows that stand in for them. */
export function inFile(rows: readonly BlockWithPlacement[], hidden: readonly string[] | undefined, parentId: string): BlockWithPlacement[] {
  const known = new Set(rows.map((row) => row.placement.position))
  const others = (hidden ?? []).filter((position) => !known.has(position))
  return [...rows.map(plainRow), ...others.map((position) => standIn(parentId, position))]
}

function standIn(parentId: string, position: string): BlockWithPlacement {
  const id = `at ${position}`
  return madeRow({ kind: 'create', blockId: id, placementId: id, parentId, position, content: '', at: 0, task: null }, {})
}

/** Where a drop's moves go in a list as `inFile` gives it: the placement they go before; null for last. */
export function dropBefore(list: readonly BlockWithPlacement[], place: NewRowPlace): string | null {
  if ('before' in place) return place.before
  const above = 'after' in place ? list.find((row) => row.placement.id === place.after) : undefined
  if (above === undefined) return null
  const { upper } = gapAt(list, above, 'after')
  return list.find((row) => row.placement.position === upper)?.placement.id ?? null
}

/** A row and the rows under it as the window holds them, for a rule that makes a row there; rows it doesn't hold leave the row as it is. */
export function withOwnRows<T extends BlockWithPlacement>(
  row: T,
  held: readonly BlockWithPlacement[] | undefined,
  hidden: readonly string[] | undefined,
): { row: T; own: BlockWithPlacement[] | null } {
  return held === undefined ? { row, own: null } : { row: { ...row, block: plainBlock(row.block) }, own: inFile(held, hidden, row.block.id) }
}

/** An edit whose last op makes a row first under its parent, for the window to land there; null for none. */
export function madeFirst(made: KeyEdit | null, shown: readonly BlockWithPlacement[] | undefined): Beside<KeyEdit> | null {
  const op = made?.edit.ops.at(-1)
  return made === null || op?.kind !== 'create' ? null : madeBeside(made, op.parentId, { end: 'first' }, shown)
}

/** The last row of a list in the file, or null for a list with none. */
export function lastInFile(rows: readonly BlockWithPlacement[]): BlockWithPlacement | null {
  return rows.reduce<BlockWithPlacement | null>((last, row) => (last === null || row.placement.position > last.placement.position ? row : last), null)
}

export type Beside<T> = T & { hold: HeldAt[] }

/**
 * An edit made from such a list, for the window to land: in the rows it
 * holds (`shown`), the rows made staying beside the row named in the list.
 */
export function madeBeside<T extends KeyEdit>(made: T, parentId: string | null, beside: MadeBeside, shown?: readonly BlockWithPlacement[]): Beside<T> {
  const list = listKey(parentId)
  const lists = new Map(made.lists)
  if (lists.has(list)) lists.set(list, shown ?? [])
  return { ...made, lists, hold: [{ list, beside }] }
}

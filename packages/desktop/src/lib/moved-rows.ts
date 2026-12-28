// Tab and Shift+Tab at the key, of a row and of a selection (backlog #2153).
// A row they bring into a list a view sorts, groups or filters stays where
// the key put it, as a row added there does (`services/held-rows.ts`): Tab at
// the end of its new siblings as shown, Shift+Tab right after its old parent.
// The rules of `@aleph/shared` leave a list a view orders to the main process,
// so they read such a list here by its places in the file (`file-order.ts`).

import {
  indentEdit,
  indentRunsEdit,
  listKey,
  outdentEdit,
  outdentRunsEdit,
  type BlockView,
  type BlockWithPlacement,
  type HiddenOf,
  type KeyEdit,
  type MoveOp,
  type Placement,
  type UnwrapAhead,
  type WrapperMade,
} from '@aleph/shared'
import type { HeldAt } from '../services/held-rows.js'
import { inFile, plainRow, withOwnRows } from './file-order.js'
import { shownAbove, viewEntries } from './view-rows.js'

type RowsOf = (key: string) => readonly BlockWithPlacement[] | undefined
/** An edit with the rows it moves held where the key put them, and the lists read ahead with it made. */
type Moved<T extends KeyEdit = KeyEdit> = T & { hold: HeldAt[]; overrides?: Map<string, readonly BlockWithPlacement[]> }

/** The row's move into a list a view orders, that list as the main process read it ahead (`viewAhead`). */
type ReadAhead = { op: MoveOp; rows: readonly BlockWithPlacement[] } | undefined

/** What the window holds for one row's Tab or Shift+Tab. */
interface AtHand {
  ahead: ReadAhead
  hidden: HiddenOf
}

/** A move into a list a view orders, read ahead, as the edit its key makes. Null when nothing was read, or the row has moved since. */
function viewMove(ahead: ReadAhead, placement: Placement): (KeyEdit & { overrides: Map<string, readonly BlockWithPlacement[]> }) | null {
  if (ahead?.op.from.parentId !== placement.parentId || ahead.op.from.position !== placement.position) return null
  return { edit: { ops: [ahead.op] }, lists: new Map(), overrides: new Map([[listKey(ahead.op.to.parentId), ahead.rows]]) }
}

/** The rows an edit moves, each run held in the list it goes into: the rows of one parent together. */
function heldWhere<T extends KeyEdit>(made: T, whereOf: (op: MoveOp) => Pick<HeldAt, 'beside' | 'view'>): Moved<T> {
  const runs = new Map<string, HeldAt & { ids: string[] }>()
  for (const op of made.edit.ops) {
    if (op.kind !== 'move') continue
    const list = listKey(op.to.parentId)
    const key = `${listKey(op.from.parentId)} ${list}`
    const run = runs.get(key) ?? { list, ids: [], ...whereOf(op) }
    run.ids.push(op.blockId)
    runs.set(key, run)
  }
  return { ...made, hold: [...runs.values()] }
}

/** Shift+Tab's place: right after the row's old parent. */
const afterParent = (op: MoveOp): Pick<HeldAt, 'beside'> => ({ beside: { after: listKey(op.from.parentId) } })

/** An edit made from a list by its places in the file, for the window to land in the rows it shows. */
function shownLists(made: KeyEdit | null, shown: RowsOf): KeyEdit | null {
  return made && { ...made, lists: new Map([...made.lists].map(([key, rows]) => [key, shown(key) ?? rows])) }
}

/** Tab: `row` last under `target`, the row shown above it, whose own rows are `own`. Null for the main process's way. */
export function tabAtKey(
  row: BlockWithPlacement,
  target: BlockWithPlacement,
  { own, wrapper, ahead, hidden }: AtHand & { own: readonly BlockWithPlacement[] | undefined; wrapper: WrapperMade | 'as-is' | undefined },
): Moved | null {
  const plain = () => {
    const file = withOwnRows(target, own, hidden(target.block.id))
    return shownLists(indentEdit(row, file.row, file.own, wrapper, hidden), () => own)
  }
  const made = indentEdit(row, target, own ?? null, wrapper, hidden) ?? viewMove(ahead, row.placement) ?? plain()
  return made && heldWhere(made, (op) => ({ beside: { end: 'last' }, view: op.to.parentId === target.block.id ? (target.block.view ?? null) : null }))
}

/** Shift+Tab: `row` right after `parent`, in `outer`, the list that shows it. Null for the main process's way. */
export function shiftTabAtKey(
  row: BlockWithPlacement,
  parent: BlockWithPlacement,
  {
    outer,
    empties,
    unwrap,
    ahead,
    hidden,
  }: AtHand & { outer: readonly BlockWithPlacement[]; /** The row was a wrapper's last. */ empties: boolean; unwrap: UnwrapAhead | undefined },
): Moved | null {
  const plain = () => {
    const key = listKey(parent.placement.parentId)
    return shownLists(outdentEdit(row, plainRow(parent), inFile(outer, hidden(key), key), false, undefined, hidden), () => outer)
  }
  const made = outdentEdit(row, parent, outer, empties, unwrap, hidden) ?? (empties ? null : (viewMove(ahead, row.placement) ?? plain()))
  return made && heldWhere(made, afterParent)
}

/** The lists a selection's rule reads: one a view orders by its places in the file, its rows still in the order shown. */
function byFile(held: RowsOf, hidden: HiddenOf): RowsOf {
  return (key) => {
    const rows = held(key)
    return rows?.some((row) => row.view !== undefined) === true ? inFile(rows, hidden(key), key) : rows
  }
}

/**
 * The selection's rule run once for each group of each list: a list a view
 * orders is read as the rows it shows in that group, so the row above is the
 * one a single row's Tab goes under, and a group's top row has none.
 */
function indentByGroup(
  rows: readonly BlockWithPlacement[],
  selected: ReadonlySet<string>,
  held: RowsOf,
  plain: RowsOf,
  hidden: HiddenOf,
): (KeyEdit & { open: string[] }) | null {
  const parts = new Map<string, { rows: BlockWithPlacement[]; read: RowsOf }>()
  for (const row of rows) {
    const key = listKey(row.placement.parentId)
    const list = held(key)
    const own = list?.find((r) => r.placement.id === row.placement.id)
    if (list !== undefined && own !== undefined && shownAbove(list, own, selected) === undefined) continue
    const group = own?.view?.group?.key
    const part = `${key} ${group ?? ''}`
    // `plain` is read for the list too: it keeps each row's own view for the hold.
    const read: RowsOf = own?.view === undefined ? plain : (at) => (at === key && plain(at) !== undefined ? inGroup(held(at), group) : plain(at))
    parts.set(part, { read, rows: [...(parts.get(part)?.rows ?? []), row] })
  }
  const made: KeyEdit & { open: string[] } = { edit: { ops: [] }, lists: new Map(), open: [] }
  for (const part of parts.values()) {
    const one = indentRunsEdit(part.rows, selected, part.read, hidden)
    if (one === null) return null
    made.edit.ops.push(...one.edit.ops)
    made.open.push(...one.open)
    for (const [key, list] of one.lists) made.lists.set(key, list)
  }
  return made.edit.ops.length === 0 ? null : made
}

/** A group's rows in the order shown, each without the view a row of its own may have. */
function inGroup(rows: readonly BlockWithPlacement[] | undefined, group: string | undefined): BlockWithPlacement[] {
  return viewEntries(rows ?? []).flatMap((entry) => (entry.kind === 'row' && entry.item.view?.group?.key === group ? [plainRow(entry.item)] : []))
}

/** A selection's Tab: each run last under the row above it. Null for the main process's way. */
export function tabSelectionAtKey(
  rows: readonly BlockWithPlacement[],
  selected: ReadonlySet<string>,
  held: RowsOf,
  hidden: HiddenOf,
): Moved<KeyEdit & { open: string[] }> | null {
  // The rows they go under may have a view of their own: the rule reads the row without it, and the hold keeps it.
  const views = new Map<string, BlockView | null>()
  const read = byFile(held, hidden)
  const plain: RowsOf = (key) =>
    read(key)?.map((row) => {
      if (row.block.view == null) return row
      views.set(row.block.id, row.block.view)
      return plainRow(row)
    })
  const made = indentByGroup(rows, selected, held, plain, hidden)
  return made && heldWhere(made, (op) => ({ beside: { end: 'last' }, view: views.get(listKey(op.to.parentId)) ?? null }))
}

/** A selection's Shift+Tab: each run right after its parent. Null for the main process's way. */
export function shiftTabSelectionAtKey(
  rows: readonly BlockWithPlacement[],
  parents: ReadonlyMap<string, BlockWithPlacement | undefined>,
  wrappers: ReadonlySet<string>,
  held: RowsOf,
  hidden: HiddenOf,
): Moved | null {
  const parentOf = (row: BlockWithPlacement) => {
    const parent = parents.get(row.placement.id)
    return parent && plainRow(parent)
  }
  const made = outdentRunsEdit(rows, parentOf, byFile(held, hidden), wrappers, hidden)
  return made && heldWhere(made, afterParent)
}

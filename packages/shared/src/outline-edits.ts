// A row's gesture as an edit of the lists that show it (P4,
// docs/plans/p4-instant-row-move.md). The window computes each gesture's
// ops from the rows it holds and lands them at the key with
// `applyOutlineOps`; the main process applies the same ops to the index
// (`apply_outline_edit`), and reads the lists back equal to what the window
// made of them, which the main process's prediction test holds.

import { generateKeyBetween } from 'fractional-indexing'
import type { BlockWithPlacement } from './types/block.js'
import type { MoveOp, OutlineEdit, OutlineOp, ReifyOp } from './types/outline-edit.js'
import { isNoView } from './types/view.js'
import { contentKind } from './content-kind.js'

/** A children list's key, as the window keeps it: the parent's id, or `null` for the roots. */
export function listKey(parentId: string | null): string {
  return parentId ?? 'null'
}

/**
 * Whether a row's own list takes an edit at the key: a plain block's, shown
 * in your order. A list a view sorts, groups or filters places its rows by
 * values a row's read doesn't bring, and a block of another kind (a search
 * node, a tag's Fields or Template, a code block) keeps rows of its own
 * kinds: the main process places them.
 */
export function editableList(row: BlockWithPlacement): boolean {
  return (row.block.kind ?? null) === null && isNoView(row.block.view)
}

/**
 * A gesture's edit, with the lists it read that the window may not show: a
 * closed row's, which opens with the row in it. The window lands the edit on
 * what it shows and on these.
 */
export interface KeyEdit {
  edit: OutlineEdit
  lists: Map<string, readonly BlockWithPlacement[]>
}

/** The wrapper a clone becomes under a Tab, as the window makes it: its id, its text, its time. */
export interface WrapperMade {
  id: string
  content: string
  at: number
}

/**
 * Tab, at the key: the row goes last under `target`, the row shown above it,
 * whose own rows are `targetRows` (null when the window hasn't read them).
 * Under a clone the row stays local (the clone rule): the clone becomes
 * `wrapper` first and the row goes under it, alone. A clone whose node is
 * one link already is a wrapper as it is (`reifyPlacementToWrapper` hands
 * it back): `wrapper` is `'as-is'`, and the row goes under it.
 * Null when the window can't make the edit itself: a clone with no wrapper
 * made, a list it can't place a row in, rows it hasn't read, or a row in a
 * list a view orders.
 */
export function indentEdit(
  row: BlockWithPlacement,
  target: BlockWithPlacement,
  targetRows: readonly BlockWithPlacement[] | null,
  wrapper?: WrapperMade | 'as-is',
): KeyEdit | null {
  if (row.view !== undefined || !editableList(target)) return null
  if (target.isClone === true && wrapper !== 'as-is') {
    if (wrapper === undefined) return null
    const reify: ReifyOp = {
      kind: 'reify',
      placementId: target.placement.id,
      canonicalId: target.block.id,
      wrapperId: wrapper.id,
      content: wrapper.content,
      at: wrapper.at,
      wasReference: target.placement.isReference ?? true,
    }
    const into = { ...target, block: { ...target.block, id: wrapper.id } }
    const op = indentOp(row, into, [])
    return op === null ? null : { edit: { ops: [reify, op] }, lists: new Map() }
  }
  const rows = targetRows ?? (target.facts?.children === 0 ? [] : null)
  // A node holds one place under each parent: the main process refuses a
  // second, and rings.
  if (rows === null || rows.some((r) => r.block.id === row.block.id)) return null
  const op = indentOp(row, target, rows)
  return op === null ? null : { edit: { ops: [op] }, lists: new Map([[listKey(target.block.id), rows]]) }
}

/**
 * Shift+Tab, at the key: the row goes right after its parent's row,
 * `parentRow`, in the grandparent's list, `grandparentRows`. Null when the
 * window can't make the edit itself: a wrapper the row leaves empty
 * (`emptiesWrapper`: it becomes a clone of its node), a list a view orders,
 * or a grandparent's list that doesn't show the parent's row.
 */
export function outdentEdit(
  row: BlockWithPlacement,
  parentRow: BlockWithPlacement,
  grandparentRows: readonly BlockWithPlacement[],
  emptiesWrapper: boolean,
): KeyEdit | null {
  if (emptiesWrapper || row.view !== undefined || parentRow.view !== undefined) return null
  if (grandparentRows.some((r) => r.block.id === row.block.id)) return null
  const op = outdentOp(row, parentRow, grandparentRows)
  return op === null ? null : { edit: { ops: [op] }, lists: new Map([[listKey(parentRow.placement.parentId), grandparentRows]]) }
}

/**
 * Tab: the row goes last under `target`, the row shown above it, whose own
 * rows are `targetRows`.
 */
export function indentOp(
  row: BlockWithPlacement,
  target: BlockWithPlacement,
  targetRows: readonly BlockWithPlacement[],
): MoveOp | null {
  const last = targetRows[targetRows.length - 1]
  const position = keyBetween(last?.placement.position ?? null, null)
  return position === null ? null : moveOp(row, { parentId: target.block.id, position })
}

/**
 * A position between two, or null when none falls between them: two rows at
 * one position, or a position no key follows (an edit outside Aleph). The
 * main process's way then, which rings.
 */
function keyBetween(a: string | null, b: string | null): string | null {
  if (a !== null && b !== null && b <= a) return null
  try {
    return generateKeyBetween(a, b)
  } catch {
    return null
  }
}

/**
 * Shift+Tab: the row goes right after its parent's row, `parentRow`, in the
 * grandparent's list, `grandparentRows`. Null when that list doesn't hold
 * the parent's row, or no key falls between it and the next.
 */
export function outdentOp(
  row: BlockWithPlacement,
  parentRow: BlockWithPlacement,
  grandparentRows: readonly BlockWithPlacement[],
): MoveOp | null {
  const at = grandparentRows.findIndex((r) => r.placement.id === parentRow.placement.id)
  if (at === -1) return null
  const next = grandparentRows[at + 1]
  const position = keyBetween(parentRow.placement.position, next?.placement.position ?? null)
  return position === null ? null : moveOp(row, { parentId: parentRow.placement.parentId, position })
}

function moveOp(row: BlockWithPlacement, to: MoveOp['to']): MoveOp {
  return {
    kind: 'move',
    placementId: row.placement.id,
    blockId: row.block.id,
    from: { parentId: row.placement.parentId, position: row.placement.position },
    to,
  }
}

/**
 * The lists `ops` change, from `lists` (every list held, by `listKey`), each
 * as the main process will read it back: a row moved out of one list and
 * into another at its position, and the facts of the rows that show its old
 * and new parents (their rows' and tasks' counts). A list `lists` doesn't
 * hold stays out: a row leaving it is only taken from the lists that hold
 * it. Only the changed lists come back, each a new array whose unchanged
 * rows keep their objects.
 *
 * `known`: rows by placement, as the edit found them, for a move whose
 * source list `lists` doesn't hold: a list read before the edit, which the
 * window brings up to it (`DataVersion`).
 */
export function applyOutlineOps(
  lists: ReadonlyMap<string, readonly BlockWithPlacement[]>,
  ops: readonly OutlineOp[],
  known?: ReadonlyMap<string, BlockWithPlacement>,
): Map<string, BlockWithPlacement[]> {
  const out = new Map<string, BlockWithPlacement[]>()
  const read = (key: string): readonly BlockWithPlacement[] | undefined => out.get(key) ?? lists.get(key)
  for (const op of ops) {
    if (op.kind === 'move') applyMove(op, read, out, lists, known)
    else if (op.kind === 'reify') applyReify(op, read, out, lists)
  }
  return out
}

/**
 * A clone made a wrapper: its row, wherever a list shows it, becomes the
 * wrapper's, as the main process reads it back (`childRows`, `finishRows`,
 * `attachRowFacts`): a new block holding one link to the node, with the
 * clone's placement, one rendering, no clone mark, and the node's tags on
 * its link. The wrapper's own list starts empty.
 */
function applyReify(
  op: ReifyOp,
  read: (key: string) => readonly BlockWithPlacement[] | undefined,
  out: Map<string, BlockWithPlacement[]>,
  lists: ReadonlyMap<string, readonly BlockWithPlacement[]>,
): void {
  for (const key of new Set([...lists.keys(), ...out.keys()])) {
    const rows = read(key)
    const at = rows?.findIndex((r) => r.placement.id === op.placementId) ?? -1
    if (rows === undefined || at === -1) continue
    const clone = rows[at]!
    const wrapper: BlockWithPlacement = {
      block: { id: op.wrapperId, content: op.content, type: contentKind(op.content, null), kind: null, createdAt: op.at, updatedAt: op.at },
      placement: { ...clone.placement, blockId: op.wrapperId },
      placementCount: 1,
      propValueRefCount: 0,
      referenceCount: 1,
      tags: [],
      ancestors: [],
      isClone: false,
      facts: { places: 1, fields: 'none', children: 0, tasks: { done: 0, total: 0 }, links: { [op.canonicalId]: clone.tags ?? [] } },
    }
    out.set(key, [...rows.slice(0, at), wrapper, ...rows.slice(at + 1)])
  }
  out.set(listKey(op.wrapperId), [])
}

/**
 * Whether an op moves a row under a block inside its own subtree, as `lists`
 * show it: cut off from every root, which the main process refuses. A
 * subtree the window doesn't show is the main process's to find.
 */
export function movesInsideItself(lists: ReadonlyMap<string, readonly BlockWithPlacement[]>, ops: readonly OutlineOp[]): boolean {
  for (const op of ops) {
    if (op.kind !== 'move' || op.to.parentId === null) continue
    if (op.to.parentId === op.blockId) return true
    const seen = new Set<string>()
    const below = [op.blockId]
    while (below.length > 0) {
      const id = below.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      for (const r of lists.get(listKey(id)) ?? []) {
        if (r.block.id === op.to.parentId) return true
        below.push(r.block.id)
      }
    }
  }
  return false
}

/** Each moved row as `lists` hold it before `ops`, by placement: `applyOutlineOps`'s `known`. */
export function rowsMovedBy(
  lists: ReadonlyMap<string, readonly BlockWithPlacement[]>,
  ops: readonly OutlineOp[],
): Map<string, BlockWithPlacement> {
  const out = new Map<string, BlockWithPlacement>()
  for (const op of ops) {
    if (op.kind !== 'move') continue
    const row = lists.get(listKey(op.from.parentId))?.find((r) => r.placement.id === op.placementId)
    if (row !== undefined) out.set(op.placementId, row)
  }
  return out
}

function applyMove(
  op: MoveOp,
  read: (key: string) => readonly BlockWithPlacement[] | undefined,
  out: Map<string, BlockWithPlacement[]>,
  lists: ReadonlyMap<string, readonly BlockWithPlacement[]>,
  known: ReadonlyMap<string, BlockWithPlacement> | undefined,
): void {
  const fromKey = listKey(op.from.parentId)
  const toKey = listKey(op.to.parentId)
  const source = read(fromKey)
  const there = source?.find((r) => r.placement.id === op.placementId)
  if (source !== undefined && there !== undefined) out.set(fromKey, source.filter((r) => r !== there))
  const found = there ?? known?.get(op.placementId)
  if (found === undefined) return
  const moved: BlockWithPlacement = {
    ...found,
    placement: { ...found.placement, parentId: op.to.parentId, position: op.to.position },
  }
  const target = read(toKey)
  if (target !== undefined) {
    out.set(toKey, insertByPosition(target.filter((r) => r.placement.id !== op.placementId), moved))
  }
  if (fromKey === toKey) return
  if (op.from.parentId !== null) countRow(op.from.parentId, moved, -1, read, out, lists)
  if (op.to.parentId !== null) countRow(op.to.parentId, moved, 1, read, out, lists)
}

/** `rows` with `row` at its position, after any row whose position is equal. */
function insertByPosition(rows: readonly BlockWithPlacement[], row: BlockWithPlacement): BlockWithPlacement[] {
  const at = rows.findIndex((r) => r.placement.position > row.placement.position)
  return at === -1 ? [...rows, row] : [...rows.slice(0, at), row, ...rows.slice(at)]
}

/**
 * `row` counted in, or out of, `parentId`'s own list, on every row that
 * shows that block and carries its facts: its rows and its tasks, as
 * `batchChildFacts` counts them, a done task left out where the parent's
 * view hides done tasks.
 */
function countRow(
  parentId: string,
  row: BlockWithPlacement,
  sign: 1 | -1,
  read: (key: string) => readonly BlockWithPlacement[] | undefined,
  out: Map<string, BlockWithPlacement[]>,
  lists: ReadonlyMap<string, readonly BlockWithPlacement[]>,
): void {
  const task = row.block.task ?? null
  for (const key of new Set([...lists.keys(), ...out.keys()])) {
    const rows = read(key)
    if (rows === undefined || !rows.some((r) => r.block.id === parentId && r.facts !== undefined)) continue
    out.set(
      key,
      rows.map((r) => {
        if (r.block.id !== parentId || r.facts === undefined) return r
        if (r.block.view?.hideDone === true && task === 'done') return r
        const { children, tasks } = r.facts
        return {
          ...r,
          facts: {
            ...r.facts,
            children: children + sign,
            tasks: task === null ? tasks : { done: tasks.done + (task === 'done' ? sign : 0), total: tasks.total + sign },
          },
        }
      }),
    )
  }
}

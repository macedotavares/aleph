// The positions and the plain row shapes the outline edits build on (P4,
// docs/plans/p4-instant-row-move.md): a leaf of `outline-edits.ts`.
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'
import type { Block, BlockWithPlacement } from './types/block.js'
import type { MoveOp } from './types/outline-edit.js'

/**
 * A position between two, or null when none falls between them: two rows at
 * one position, or a position no key follows (an edit outside Aleph). The
 * main process's way then, which rings. With `hidden`, the positions of the
 * rows the list's view hides (done tasks), the key falls below the first of
 * them past `a`, so the row made or moved there ties with none
 * (2026-11-14): a key between two rows shown could be the very one a hidden
 * task took, made between the same two before it was ticked.
 */
export function keyBetween(a: string | null, b: string | null, hidden?: readonly string[]): string | null {
  const upper = clearOf(a, b, hidden)
  if (a !== null && upper !== null && upper <= a) return null
  try {
    return generateKeyBetween(a, upper)
  } catch {
    return null // why: the key library throws when no key fits between the two or one isn't a key; null says no room.
  }
}

/** `n` positions between two, in order, or null when none fall between them; clear of `hidden` as `keyBetween`. */
export function keysBetween(a: string | null, b: string | null, n: number, hidden?: readonly string[]): string[] | null {
  const upper = clearOf(a, b, hidden)
  if (a !== null && upper !== null && upper <= a) return null
  try {
    return generateNKeysBetween(a, upper, n)
  } catch {
    return null // why: the key library throws when no key fits between the two or one isn't a key; null says no room.
  }
}

/** `b`, or the first hidden position between `a` and it. */
function clearOf(a: string | null, b: string | null, hidden: readonly string[] | undefined): string | null {
  let upper = b
  for (const h of hidden ?? []) if ((a === null || h > a) && (upper === null || h < upper)) upper = h
  return upper
}

/** Rows by their positions: what the neighbours below read. */
type Placed = Pick<BlockWithPlacement, 'placement'>

/** Whether two rows of `list` stand at `position`. */
function shared(list: readonly Placed[], position: string): boolean {
  return list.filter((r) => r.placement.position === position).length > 1
}

/**
 * The position right after `position` in the file, among `list`'s rows
 * whatever order they are in; null after the last. A list a view sorts or
 * groups holds its rows in the order shown, where the row beside another is
 * rarely its neighbour in the file (backlog #2153). Where two rows share the
 * position it is that one, and no key goes between them.
 */
export function nextPosition(list: readonly Placed[], position: string): string | null {
  if (shared(list, position)) return position
  let next: string | null = null
  for (const { placement } of list) if (placement.position > position && (next === null || placement.position < next)) next = placement.position
  return next
}

/** The position right before `position` in the file, among `list`'s rows (`nextPosition`); null before the first. */
export function previousPosition(list: readonly Placed[], position: string): string | null {
  if (shared(list, position)) return position
  let previous: string | null = null
  for (const { placement } of list) if (placement.position < position && (previous === null || placement.position > previous)) previous = placement.position
  return previous
}

/** The first position in the file among `list`'s rows, whatever order they are in; null for none. */
export function firstPosition(list: readonly Placed[]): string | null {
  return nextPosition(list, '')
}

/** The last position in the file among `list`'s rows, whatever order they are in; null for none. */
export function lastPosition(list: readonly Placed[]): string | null {
  let last: string | null = null
  for (const { placement } of list) if (last === null || placement.position > last) last = placement.position
  return last
}

export function moveOp(row: BlockWithPlacement, to: MoveOp['to']): MoveOp {
  return {
    kind: 'move',
    placementId: row.placement.id,
    blockId: row.block.id,
    from: { parentId: row.placement.parentId, position: row.placement.position },
    to,
  }
}

/** A block as `toBlock` lays it out, its keys in its order: what a row's equality reads. */
export function laidOut(block: Block): Block {
  const { id, content, type, kind, createdAt, updatedAt, templateTag, note, task, closedAt, codeHeader, clipPlace, clipDocument, aliases, ...rest } = block
  return {
    id,
    content,
    type,
    kind,
    createdAt,
    updatedAt,
    ...(templateTag !== undefined ? { templateTag } : {}),
    ...(note !== undefined ? { note } : {}),
    ...(task !== undefined ? { task } : {}),
    ...(closedAt !== undefined ? { closedAt } : {}),
    ...(codeHeader !== undefined ? { codeHeader } : {}),
    ...(clipPlace !== undefined ? { clipPlace } : {}),
    ...(clipDocument !== undefined ? { clipDocument } : {}),
    ...(aliases !== undefined ? { aliases } : {}),
    ...rest,
  }
}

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

/**
 * Whether another row at the row's own position stands on that side of it.
 * A list in the file's order says which of the two comes first; one a view
 * orders can't, and counts it on both sides.
 */
function twinBeside(list: readonly Placed[], { id, position }: Placed['placement'], side: 'after' | 'before'): boolean {
  const twins = list.filter((r) => r.placement.position === position)
  if (twins.length < 2) return false
  if (list.some((r, i) => r.placement.position < (list[i - 1]?.placement.position ?? ''))) return true
  return twins.at(side === 'after' ? -1 : 0)?.placement.id !== id
}

/**
 * The position right after a row's in the file, among `list`'s rows whatever
 * order they are in; null after the last. A list a view sorts or groups holds
 * its rows in the order shown, where the row beside another is rarely its
 * neighbour in the file (backlog #2153). Where another row at its position
 * follows it, it is that one, and no key goes between them.
 */
export function nextPosition(list: readonly Placed[], { placement }: Placed): string | null {
  return twinBeside(list, placement, 'after') ? placement.position : lowestAbove(list, placement.position)
}

/** The position right before a row's in the file, among `list`'s rows (`nextPosition`); null before the first. */
export function previousPosition(list: readonly Placed[], { placement }: Placed): string | null {
  if (twinBeside(list, placement, 'before')) return placement.position
  let previous: string | null = null
  for (const { placement: p } of list) if (p.position < placement.position && (previous === null || p.position > previous)) previous = p.position
  return previous
}

/** The lowest position past `position` among `list`'s rows; null for none. */
export function lowestAbove(list: readonly Placed[], position: string): string | null {
  let next: string | null = null
  for (const { placement } of list) if (placement.position > position && (next === null || placement.position < next)) next = placement.position
  return next
}

/** The first position in the file among `list`'s rows, whatever order they are in; null for none. */
export function firstPosition(list: readonly Placed[]): string | null {
  return lowestAbove(list, '')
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

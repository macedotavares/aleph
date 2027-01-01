import type { Command, SharedPoint } from './types.js'
import { touchedBy } from './touched.js'

// An undo of a structural step in a node shared with other people
// (docs/plans/shared-node.md, D45): a row added, moved or taken away, a split
// or a merge. It runs its inverse only where the node still holds the step's
// own change. When someone else edited one of the step's rows since, moved
// it or gave it rows, the step is skipped and a toast names them. Typing is
// the copy's own step (D17), and a Restore writes each text into the node's
// document (SN5): both keep the other members' words already.
//
// The window's copies register here when the first one opens
// (`shared-replica.ts`), so a window that shows no shared node never asks.

/** What the window's copies answer the history about a step on shared rows. */
export interface SharedLater {
  /** The node whose open copy holds one of `rows`, and that copy's version now, as Loro encodes one; null where none does. */
  pointOf(rows: readonly string[]): { node: string; point: Uint8Array } | null
  /** The names of the people besides this one who changed one of `rows` of `node` since `point`; '' for one with no name. */
  later(node: string, point: Uint8Array, rows: readonly string[]): Promise<string[]>
}

let copies: SharedLater | null = null

/** The window's copies, from the first one's open on. */
export function setSharedLater(next: SharedLater | null): void {
  copies = next
}

/** The rows a command made or moved a row under: they find the node of a row its copy doesn't hold yet. */
function parentsOf(c: Command): Array<string | null | undefined> {
  if (c.kind === 'movePlacement') return [c.oldParentId, c.newParentId]
  if (c.kind === 'createBlock' || c.kind === 'createPlacement' || c.kind === 'removePlacement') return [c.parentId]
  return []
}

/** The rows a step changed, a moved row among them, and the rows it made or moved others under. */
function rowsOf(commands: readonly Command[]): { rows: string[]; near: string[] } {
  const moved = commands.flatMap((c) => (c.kind === 'movePlacement' && c.blockId !== undefined ? [c.blockId] : []))
  const rows = new Set([...touchedBy(commands).blocks, ...moved])
  const near = new Set(commands.flatMap(parentsOf).filter((id): id is string => typeof id === 'string'))
  return { rows: [...rows], near: [...near].filter((id) => !rows.has(id)) }
}

/** Whether undoing the command changes texts alone, by an edit the node's document merges with what others typed since: typing, and a Restore (SN5). */
const mergesText = (c: Command): boolean => c.kind === 'sharedText' || (c.kind === 'restoreVersion' && c.receipt.shared !== undefined)

/**
 * Where a step stands, for the check its undo makes: undefined for a step on
 * no row of a shared node, and for one of texts alone.
 */
export function sharedPointOf(commands: readonly Command[]): SharedPoint | undefined {
  if (copies === null || commands.every(mergesText)) return undefined
  const { rows, near } = rowsOf(commands)
  const at = copies.pointOf([...rows, ...near])
  return at === null || rows.length === 0 ? undefined : { ...at, rows, near }
}

/** The names of the people besides this one who changed the step's rows since it was made, or since its last undo or redo. */
export async function laterNames(shared: SharedPoint): Promise<string[]> {
  return copies === null ? [] : copies.later(shared.node, shared.point, shared.rows)
}

/** The step's point once its undo or redo ran: what the others change after this is what its next undo or redo asks about. */
export function pointNow(shared: SharedPoint): SharedPoint {
  const at = copies?.pointOf([...shared.rows, ...shared.near]) ?? null
  return at?.node === shared.node ? { ...shared, point: at.point } : shared
}

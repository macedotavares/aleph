// Small readers of the row-gesture walks' texts and lists (outline-edit.test.ts):
// links in a row's text, and a list in the order of its positions.

import type { BlockWithPlacement, OutlineEdit } from '@aleph/shared'

/** A link to a node with its label, anywhere in a text. */
export const NODE_LINK = /\[\[id:[^\]]+\]\[[^\]]*\]\]/
export const NODE_LINK_ALL = /\[\[id:[^\]]+\]\[[^\]]*\]\]/g
/** A text that is one link to a node, whole: a link alone on its row. */
export const SOLE_LINK = /^\[\[(?:id|ref):[^\]]+\](\[[^\]]*\])?\]$/

/**
 * Whether an edit makes or takes away a link alone on a row, or writes a
 * row's text into one or out of one: a place its node gains or loses
 * (docs/plans/exact-clones.md).
 */
export function touchesLinkOnly(edit: OutlineEdit, before: Map<string, BlockWithPlacement[]>): boolean {
  const sole = (text: string) => SOLE_LINK.test(text.trim())
  const rows = [...before.values()].flat()
  return edit.ops.some(
    (op) =>
      (op.kind === 'create' && sole(op.content)) ||
      (op.kind === 'text' && op.content !== op.before && (sole(op.before) || sole(op.content))) ||
      (op.kind === 'trash' && sole(rows.find((r) => r.placement.id === op.placementId)?.block.content ?? '')),
  )
}

/** Whether offset `i` of `text` falls inside a link's markup, where no caret stands. */
export function insideLink(text: string, i: number): boolean {
  for (const m of text.matchAll(/\[\[[^\]]*\](\[[^\]]*\])?\]/g)) {
    const at = m.index
    if (i > at && i < at + m[0].length) return true
  }
  return false
}

/** A list's rows in the order of their positions, as the window reads ahead a list a view orders. */
export function byPosition(rows: readonly BlockWithPlacement[]): BlockWithPlacement[] {
  return [...rows].sort((a, b) => (a.placement.position < b.placement.position ? -1 : 1))
}

/** A gesture and the lists it was made from, as the window held them before it. */
export type Meant =
  | { gesture: 'tab'; row: BlockWithPlacement; into: string; intoRows: readonly BlockWithPlacement[] | null }
  | { gesture: 'shift-tab'; row: BlockWithPlacement; parentRow: BlockWithPlacement; grandRows: readonly BlockWithPlacement[] }
  | {
      gesture: 'enter'
      row: BlockWithPlacement
      list: readonly BlockWithPlacement[]
      where: 'above' | 'after' | 'first'
      children: readonly BlockWithPlacement[] | null
    }
  | { gesture: 'drop'; run: readonly BlockWithPlacement[]; into: string; staying: readonly BlockWithPlacement[]; before: string | null }

/**
 * What a gesture means, read straight from the lists before it and the ops
 * its builder made, as no builder's own helper reads it (S1 of the test
 * audit): Tab puts the row last under the row above; Shift+Tab right after
 * its parent, under the grandparent; Enter right after its row, above it,
 * or first among its rows; a drop before the row it names, or last. A
 * builder that writes another place into an op fails here although the
 * window and the main process both take it alike. The gesture's wrapper
 * cases (a clone's reify, an unwrap) are left to the walk's own checks.
 * The sentence for what is wrong, '' when the ops mean what it says, and
 * null for a wrapper case.
 */
export function meaningApart(meant: Meant, edit: OutlineEdit): string | null {
  if (edit.ops.some((op) => op.kind === 'reify' || op.kind === 'unwrap')) return null
  const moves = edit.ops.flatMap((op) => (op.kind === 'move' ? [op] : []))
  const creates = edit.ops.flatMap((op) => (op.kind === 'create' ? [op] : []))
  const after = (low: string | null, high: string | null, position: string | undefined) =>
    position !== undefined && (low === null || position > low) && (high === null || position < high)
  const at = (rows: readonly BlockWithPlacement[], id: string) => rows.findIndex((r) => r.placement.id === id)
  const positionAt = (rows: readonly BlockWithPlacement[], i: number) => rows[i]?.placement.position ?? null
  switch (meant.gesture) {
    case 'tab': {
      const to = moves.find((m) => m.placementId === meant.row.placement.id)?.to
      if (to?.parentId !== meant.into) return `Tab put the row under ${String(to?.parentId)}, not the row above (${meant.into})`
      const last = meant.intoRows === null ? null : positionAt(meant.intoRows, meant.intoRows.length - 1)
      return after(last, null, to.position) ? '' : `Tab put the row at ${to.position}, not last under the row above (after ${String(last)})`
    }
    case 'shift-tab': {
      const to = moves.find((m) => m.placementId === meant.row.placement.id)?.to
      if (to?.parentId !== meant.parentRow.placement.parentId) return `Shift+Tab put the row under ${String(to?.parentId)}, not its grandparent`
      const i = at(meant.grandRows, meant.parentRow.placement.id)
      return after(meant.parentRow.placement.position, positionAt(meant.grandRows, i + 1), to.position)
        ? ''
        : `Shift+Tab put the row at ${to.position}, not right after its parent`
    }
    case 'enter': {
      const made = creates[0]
      const i = at(meant.list, meant.row.placement.id)
      if (made === undefined) return 'Enter made no row'
      if (meant.where === 'first') {
        return made.parentId === meant.row.block.id && after(null, meant.children === null ? null : positionAt(meant.children, 0), made.position)
          ? ''
          : `Enter put the new row at ${made.position} under ${String(made.parentId)}, not first among the row's rows`
      }
      const [low, high] =
        meant.where === 'after' ? [meant.row.placement.position, positionAt(meant.list, i + 1)] : [positionAt(meant.list, i - 1), meant.row.placement.position]
      return made.parentId === meant.row.placement.parentId && after(low, high, made.position)
        ? ''
        : `Enter (${meant.where}) put the new row at ${made.position} under ${String(made.parentId)}, off its place beside the row`
    }
    case 'drop': {
      const named = meant.before === null ? -1 : at(meant.staying, meant.before)
      const slot = named === -1 ? meant.staying.length : named
      const [low, high] = [positionAt(meant.staying, slot - 1), positionAt(meant.staying, slot)]
      const placed = meant.run.map((r) => moves.find((m) => m.placementId === r.placement.id)?.to)
      for (const [k, to] of placed.entries()) {
        if (to?.parentId !== meant.into) return `a drop put row ${String(k)} under ${String(to?.parentId)}, not ${meant.into}`
        if (!after(low, high, to.position) || (k > 0 && to.position <= (placed[k - 1]?.position ?? '')))
          return `a drop put row ${String(k)} at ${to.position}, not in order between ${String(low)} and ${String(high)}`
      }
      return ''
    }
  }
}

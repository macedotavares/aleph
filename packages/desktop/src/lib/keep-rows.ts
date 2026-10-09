import type { BlockWithPlacement } from '@aleph/shared'

// A list fetched again after an edit comes back as new objects, one per
// row, though almost every row is as it was. The rows are told apart by
// identity (`OutlineItem` is memoized on its props), so a row equal to the
// one the list had keeps that object, and renders nothing again. The typed
// row's save re-rendered every row of a 5,000-row page before this (VZ1,
// stage 1, docs/plans/virtualization.md).

const texts = new WeakMap<BlockWithPlacement, string>()

/** The row as text, once per object. */
function textOf(row: BlockWithPlacement): string {
  let s = texts.get(row)
  if (s === undefined) {
    s = JSON.stringify(row)
    texts.set(row, s)
  }
  return s
}

/**
 * `next` with every row equal to the one `prev` had at its placement
 * replaced by that object; `prev` itself when every row is as it was, in
 * the same order.
 */
export function keepUnchangedRows(prev: readonly BlockWithPlacement[], next: readonly BlockWithPlacement[]): BlockWithPlacement[] {
  if (prev === next) return next as BlockWithPlacement[]
  if (prev.length === 0) return next as BlockWithPlacement[]
  const had = new Map(prev.map((row) => [row.placement.id, row]))
  let same = prev.length === next.length
  const out = next.map((row, i) => {
    const old = had.get(row.placement.id)
    if (old === undefined || textOf(old) !== textOf(row)) {
      same = false
      return row
    }
    if (prev[i] !== old) same = false
    return old
  })
  return same ? (prev as BlockWithPlacement[]) : out
}

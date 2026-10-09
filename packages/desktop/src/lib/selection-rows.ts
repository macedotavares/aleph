import type { RowsModel, VisibleRow } from './visible-rows.js'

// The reads selection needs, in one place (O3), from the visible-rows model
// (`lib/visible-rows.ts`, VZ1 stage 2): the rows on screen in order, each
// knowing the row it sits under, so the tree is read from what the outline
// renders. They read the DOM before this, `.outline-item-row` elements in
// document order and `.closest('.outline-item')` for a parent, which a row
// has to be mounted to answer.

/** Keys of every visible row from `from` to `to`, inclusive, either way round. */
export function rangeKeys(rows: readonly VisibleRow[], from: string, to: string): string[] {
  const keys = rows.map((r) => r.key)
  const a = keys.indexOf(from)
  const b = keys.indexOf(to)
  if (a === -1 || b === -1) return b === -1 ? [] : [to]
  const [lo, hi] = a <= b ? [a, b] : [b, a]
  return keys.slice(lo, hi + 1)
}

/**
 * The selected rows no selected row contains, in visible order. A child of
 * a selected row moves and deletes with it, so it is left out.
 */
export function topMostSelected(rows: RowsModel, keys: ReadonlySet<string>): VisibleRow[] {
  return rows.visible().filter((row) => {
    if (!keys.has(row.key)) return false
    for (let up = row.parent; up !== null; up = up.parent) {
      if (keys.has(up.key)) return false
    }
    return true
  })
}

/** The key of the row whose editor has focus, if any. */
export function focusedRowKey(rows: RowsModel): string | null {
  return rows.rowAt(document.activeElement)?.key ?? null
}

// The DOM reads selection needs, in one place (O3). Rows carry their
// identity as data attributes (`BlockRowShell`); an outline item nests its
// children's items inside its own, so the tree can be read from the DOM.

const ROW_SELECTOR = '.outline-item-row[data-row-key]'

/**
 * Rows that are on screen in the outline, in the order they appear. Rows
 * inside a search node's setup panel are part of a clause, not of the
 * outline. A field's name in a properties table heads the field, and its
 * row is its definition's place in Properties: deleted with a selection,
 * that place went, and every table the field heads drew it as a key no tag
 * binds. Rows under a collapsed parent have no box.
 */
export function visibleRows(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(ROW_SELECTOR)).filter(
    (row) =>
      !row.closest('.search-setup-panel, .property-table-key') && row.getClientRects().length > 0,
  )
}

/** Keys of every visible row from `from` to `to`, inclusive, either way round. */
export function rangeKeys(rows: HTMLElement[], from: string, to: string): string[] {
  const keys = rows.map((r) => r.dataset.rowKey ?? '')
  const a = keys.indexOf(from)
  const b = keys.indexOf(to)
  if (a === -1 || b === -1) return b === -1 ? [] : [to]
  const [lo, hi] = a <= b ? [a, b] : [b, a]
  return keys.slice(lo, hi + 1)
}

/** The row of the outline item that holds `row`, or null at the top. */
export function parentRow(row: HTMLElement): HTMLElement | null {
  const item = row.closest('.outline-item')
  const parentItem = item?.parentElement?.closest('.outline-item')
  return parentItem?.querySelector<HTMLElement>(`:scope > ${ROW_SELECTOR}`) ?? null
}

/**
 * The selected rows no selected row contains, in visible order. A child of
 * a selected row moves and deletes with it, so it is left out.
 */
export function topMostSelected(container: HTMLElement, keys: ReadonlySet<string>): HTMLElement[] {
  return visibleRows(container).filter((row) => {
    if (!keys.has(row.dataset.rowKey ?? '')) return false
    for (let up = parentRow(row); up; up = parentRow(up)) {
      if (keys.has(up.dataset.rowKey ?? '')) return false
    }
    return true
  })
}

/** The key of the row whose editor has focus, if any. */
export function focusedRowKey(): string | null {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return null
  return active.closest<HTMLElement>(ROW_SELECTOR)?.dataset.rowKey ?? null
}

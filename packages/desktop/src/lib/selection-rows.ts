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
  return topMostOf(rows.visible(), keys)
}

/** `topMostSelected` over rows already read from the model. */
export function topMostOf(rows: readonly VisibleRow[], keys: ReadonlySet<string>): VisibleRow[] {
  return rows.filter((row) => {
    if (!keys.has(row.key)) return false
    for (let up = row.parent; up !== null; up = up.parent) {
      if (keys.has(up.key)) return false
    }
    return true
  })
}

/** The rows of the page itself: References and the Properties tables left out. */
export function pageRows(rows: readonly VisibleRow[]): VisibleRow[] {
  return rows.filter((row) => !row.inReferences && !row.inProperties)
}

/**
 * The seeds and their branches: every row under a seed in the seed's own
 * section, so a selected row paints with its open children, as a range
 * does, and a tree row's table and References stay out.
 */
function withBranches(rows: readonly VisibleRow[], seeds: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  for (const row of rows) {
    if (seeds.has(row.key)) {
      out.add(row.key)
      continue
    }
    for (let up = row.parent; up !== null; up = up.parent) {
      if (!seeds.has(up.key)) continue
      if (up.inReferences === row.inReferences && up.inProperties === row.inProperties) out.add(row.key)
      break
    }
  }
  return out
}

/**
 * Select All's next step (docs/spec.md, Cmd+A), a ladder the press climbs:
 * a row's siblings, their parent, the parent's siblings, and so on up to
 * every row of the page. The step starts from `from`, the row whose text
 * (or pill) the first press selected, or else from the top-most rows of
 * `selected`. Each start row's list (the rows beside it, mounted or not)
 * joins the selection; once every one of those lists is selected already,
 * each start row's parent joins instead; a selected list at the page's own
 * level means every row of the page. What was selected stays, and every
 * selected row paints with its branch. Returns the keys to select.
 */
export function widenedSelection(
  rows: readonly VisibleRow[],
  selected: ReadonlySet<string>,
  from: VisibleRow | null = null,
): Set<string> {
  const start = from !== null ? [from] : topMostOf(rows, selected)
  const seeds = new Set(selected)
  // The siblings: the rows of the list each start row came from.
  let grew = false
  for (const row of start) {
    for (const sibling of rows) {
      if (sibling.listKeys !== row.listKeys || seeds.has(sibling.key)) continue
      seeds.add(sibling.key)
      grew = true
    }
  }
  if (grew) return withBranches(rows, seeds)
  // Every list selected already: the parents.
  for (const row of start) {
    if (row.parent === null) {
      for (const r of pageRows(rows)) seeds.add(r.key)
      return withBranches(rows, seeds)
    }
    seeds.add(row.parent.key)
  }
  return withBranches(rows, seeds)
}

/** The key of the row whose editor has focus, if any. */
export function focusedRowKey(rows: RowsModel): string | null {
  return rows.rowAt(document.activeElement)?.key ?? null
}

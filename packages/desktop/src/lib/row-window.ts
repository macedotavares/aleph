// The window over a page's top-level rows (VZ1, stage 3,
// docs/plans/virtualization.md): what it renders, as numbers and a pure
// function. The component is `components/outliner/RowWindow.tsx`.

/** A page with this many top-level entries or more renders through the window. */
export const WINDOW_FROM = 200

/** A row's height before it is measured: one line of body text and its margin. */
export const ROW_ESTIMATE_PX = 24

/** Rows rendered beyond each edge of the view, so a scroll finds them there. */
export const OVERSCAN_ROWS = 8

/**
 * The indexes the window renders: the contiguous range the scroll gives,
 * and the pinned entries outside it (the focused row's, the dragged rows'),
 * in order, each once. A pinned index past the list is dropped.
 */
export function windowIndexes(range: readonly number[], pinned: readonly number[], count: number): number[] {
  const out = new Set<number>(range)
  for (const i of pinned) if (i >= 0 && i < count) out.add(i)
  return [...out].sort((a, b) => a - b)
}

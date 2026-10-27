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
 * Rows of a long list held in part read past each edge of the view (EA10,
 * docs/plans/ea10-long-lists-by-window.md, §3): the arrows and a scroll find
 * them held, and a gesture's rows beside it are always read.
 */
export const READ_PAST_VIEW = 100

/** Rows of a long list held past each edge of the view before they are let go. */
export const HOLD_PAST_VIEW = 600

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

/** A contiguous span of entries, first and last included. */
export interface EntrySpan {
  lo: number
  hi: number
}

/**
 * The entries to mount by distance (the continuous calendar, 2026-10-16):
 * the ones in view, every entry within `overscan` pixels past either edge,
 * and those of the span mounted before (`kept`) until they are more than
 * `keep` pixels past the view. Counted in entries, a tall day held screens
 * of rows mounted; in pixels, small days mount several at a time and tall
 * ones one or two. `size` is an entry's height, measured or estimated.
 */
export function spanByDistance(
  view: EntrySpan,
  count: number,
  size: (index: number) => number,
  overscan: number,
  keep: number,
  kept: EntrySpan | null,
): EntrySpan {
  if (count === 0) return { lo: 0, hi: -1 }
  const first = Math.max(0, Math.min(view.lo, count - 1))
  const last = Math.max(first, Math.min(view.hi, count - 1))
  // Past each edge until `overscan` pixels are covered.
  let lo = first
  for (let px = 0; lo > 0 && px < overscan; ) px += size(--lo)
  let hi = last
  for (let px = 0; hi < count - 1 && px < overscan; ) px += size(++hi)
  if (kept === null) return { lo, hi }
  // The kept span holds an entry while the gap between it and the view
  // (the entries between them) is no more than `keep`.
  let keptLo = Math.min(lo, Math.max(0, kept.lo))
  let gap = 0
  for (let i = first - 1; i > keptLo; i--) gap += size(i)
  while (keptLo < lo && gap > keep) {
    keptLo++
    gap -= size(keptLo)
  }
  let keptHi = Math.max(hi, Math.min(count - 1, kept.hi))
  gap = 0
  for (let i = last + 1; i < keptHi; i++) gap += size(i)
  while (keptHi > hi && gap > keep) {
    keptHi--
    gap -= size(keptHi)
  }
  return { lo: keptLo, hi: keptHi }
}

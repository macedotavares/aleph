import { present } from '@aleph/shared'
// A path stays on one line (Miguel, 2026-10-07: "I don't want multiple-line
// breadcrumbs"). When its crumbs don't fit, the ones after the first fold
// into a `…` that lists them, and as many of the last as fit stay: the first
// says where the path starts, the last where the page sits. Pure: the
// widths come from the DOM (`CrumbPath`).

/**
 * How many crumbs after the first to fold, given each crumb's width (its
 * chevron included), the `…`'s, the gap between items and the room. Folds
 * none when all fit; always keeps the first and the last, even when those
 * two and the `…` overflow: the last is then cut short (`foldedOverflows`).
 */
export function crumbsToFold(widths: readonly number[], moreWidth: number, gap: number, room: number): number {
  const n = widths.length
  const row = (ws: readonly number[]) => ws.reduce((a, b) => a + b, 0) + gap * Math.max(0, ws.length - 1)
  if (n <= 2 || row(widths) <= room + 0.5) return 0
  // First, the `…`, then the last crumbs, from the end, while they fit.
  let used = present(widths[0]) + gap + moreWidth
  let kept = 0
  for (let i = n - 1; i >= 1; i--) {
    const next = used + gap + present(widths[i])
    if (kept > 0 && next > room + 0.5) break
    used = next
    kept += 1
  }
  return Math.max(0, n - 1 - kept)
}

/** Whether what `crumbsToFold` keeps is still wider than the room, so the last crumb is cut short. */
export function foldedOverflows(widths: readonly number[], fold: number, moreWidth: number, gap: number, room: number): boolean {
  const shown = widths.filter((_, i) => i === 0 || i > fold)
  if (fold > 0) shown.push(moreWidth)
  return shown.length > 1 && shown.reduce((a, b) => a + b, 0) + gap * (shown.length - 1) > room + 0.5
}

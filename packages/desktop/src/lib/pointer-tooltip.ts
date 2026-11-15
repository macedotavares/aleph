// Where a tooltip that follows the pointer goes (the Graph's, your word of
// 2026-11-13): below and right of the pointer by `gap`, on the other side
// along an axis where that side has no room, and kept inside the window by
// `margin`, so a node near the bottom or right edge opens its tooltip on
// the side with room.

/** The tooltip's top-left, in the window's pixels. */
export function pointerTooltipAt(
  x: number,
  y: number,
  size: { width: number; height: number },
  view: { width: number; height: number },
  gap = 14,
  margin = 8,
): { left: number; top: number } {
  const flip = (at: number, extent: number, room: number) => {
    const after = at + gap
    if (after + extent <= room - margin) return after
    const before = at - gap - extent
    if (before >= margin) return before
    return Math.max(margin, Math.min(after, room - margin - extent))
  }
  return { left: flip(x, size.width, view.width), top: flip(y, size.height, view.height) }
}

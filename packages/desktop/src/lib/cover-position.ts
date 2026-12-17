// A page's cover's place in its band (docs/plans/page-icons-and-covers.md,
// part 3b, Reposition): how far down the picture the band shows, from 0 (its
// top) to 100 (its bottom), the picture's vertical `object-position` under
// `object-fit: cover`. Null is its centre, where a new cover starts.

/** The place a cover shows when none was kept. */
export const COVER_CENTRE = 50

/** `y` held within 0 to 100, to a tenth, as the index keeps it. */
export function keptCoverY(y: number): number {
  return Math.round(Math.min(100, Math.max(0, y)) * 10) / 10
}

/**
 * How many pixels of a picture of `natural` size its band of `box` size
 * crops off vertically under `object-fit: cover`: the room a drag moves it
 * through. Zero when the picture fills the band's height exactly, or is
 * cropped only at its sides.
 */
export function coverOverflow(natural: { width: number; height: number }, box: { width: number; height: number }): number {
  if (natural.width <= 0 || natural.height <= 0 || box.width <= 0 || box.height <= 0) return 0
  const scale = Math.max(box.width / natural.width, box.height / natural.height)
  return Math.max(0, natural.height * scale - box.height)
}

/**
 * The place after the pointer moved `dy` pixels from where a drag began at
 * `from`: the picture follows the pointer, so a drag down shows more of its
 * top. Unmoved when the band crops nothing off vertically.
 */
export function draggedCoverY(from: number, dy: number, overflow: number): number {
  if (overflow < 1) return from
  return keptCoverY(from - (dy / overflow) * 100)
}

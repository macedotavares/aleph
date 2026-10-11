// The graph's far plane, its backdrop (TASKS.md, Graph, filed 2026-10-07; your answer of
// 2026-10-09: a sparse dot grid and a faint glow at the graph's centre of
// mass). Something far away behind the graph: a plane where a point sits at
// the viewport's centre plus a fraction of the offset the camera gives it
// from that centre, so a pan moves the plane a quarter as far and a zoom
// scales it by a damped power. The glow stands behind the graph at rest and,
// when you pan away, drifts after it, so it says where the graph is. Under
// Reduce Motion the plane holds still: the grid is a fixed frame, the glow
// at the centre.
//
// Both layers move by transform alone (design-system D84), so a camera
// frame costs the compositor a matrix and repaints nothing.

/** The dots' spacing at rest, in px. */
export const FAR_GRID = 32
/** How far the plane moves for a pan of the graph: a quarter. */
export const FAR_PAN = 0.25
/** The plane scales by the camera's zoom to this power: ×2 at the closest zoom (16). */
export const FAR_ZOOM = 0.25

export interface FarCamera {
  k: number
  x: number
  y: number
}

export interface FarLayer {
  x: number
  y: number
  scale: number
}

/**
 * Where the backdrop's two layers go for a camera: the dot layer's top-left
 * corner, wrapped to within one tile to the left of and above the view so a
 * layer a few views wide covers any pan, and the glow's centre.
 */
export function farPlace(
  camera: FarCamera,
  centroid: { x: number; y: number } | null,
  viewport: { width: number; height: number },
  reduced: boolean,
): { dots: FarLayer; glow: FarLayer } {
  const cx = viewport.width / 2
  const cy = viewport.height / 2
  if (reduced) return { dots: { x: 0, y: 0, scale: 1 }, glow: { x: cx, y: cy, scale: 1 } }
  const scale = Math.pow(camera.k, FAR_ZOOM)
  const tile = FAR_GRID * scale
  // A point the camera puts at (sx, sy), on the far plane.
  const far = (sx: number, sy: number) => ({ x: cx + (sx - cx) * FAR_PAN, y: cy + (sy - cy) * FAR_PAN })
  // The grid is anchored at the graph's own origin, which the camera puts at (x, y).
  const origin = far(camera.x, camera.y)
  const wrap = (v: number) => (((v % tile) + tile) % tile) - tile
  const glow =
    centroid === null ? { x: cx, y: cy } : far(camera.k * centroid.x + camera.x, camera.k * centroid.y + camera.y)
  return { dots: { x: wrap(origin.x), y: wrap(origin.y), scale }, glow: { ...glow, scale } }
}

/** The mean of the nodes' positions, or null with none placed. */
export function centroidOf(nodes: Iterable<{ x?: number | undefined; y?: number | undefined }>): { x: number; y: number } | null {
  let sx = 0
  let sy = 0
  let n = 0
  for (const node of nodes) {
    if (node.x == null || node.y == null) continue
    sx += node.x
    sy += node.y
    n++
  }
  return n === 0 ? null : { x: sx / n, y: sy / n }
}

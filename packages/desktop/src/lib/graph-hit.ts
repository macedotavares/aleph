// Which node is under a screen point (docs/plans/graph-canvas.md): the
// topmost disc that contains it. A raised node draws above the rest, and a
// later node above an earlier one; a hidden node is never hit; a tag ring's
// interior counts, as its transparent SVG fill did. Labels take no pointer.
//
// With a grid of the places (graph-grid.ts, EA14c), only the nodes filed
// near the point are tested: within the largest radius on screen, widened
// by `drift`, the farthest any node has moved across or down since the grid
// was built, so the answer is the one testing every node gives.

import { visitNear, type PlaceGrid } from './graph-grid.js'
import { nodeScreenScale } from './graph-labels.js'
import type { GraphCamera, GraphScene } from './graph-scene.js'

export interface NearPlaces {
  grid: PlaceGrid
  drift: number
  /** The largest node radius, in world units before the size slider. */
  maxR: number
}

export function nodeAt(scene: GraphScene, camera: GraphCamera, px: number, py: number, near: NearPlaces | null = null): number {
  const { k, x: tx, y: ty } = camera
  const s = nodeScreenScale(k) * scene.nodeSize
  const hits = (i: number): boolean => {
    const dx = Number(scene.x[i]) * k + tx - px
    const dy = Number(scene.y[i]) * k + ty - py
    const sr = Number(scene.r[i]) * s
    return dx * dx + dy * dy <= sr * sr
  }
  if (scene.raisedNodes.size > 0) {
    const raised = Array.from(scene.raisedNodes.keys())
    for (let j = raised.length - 1; j >= 0; j--) {
      const i = Number(raised[j])
      if (scene.hidden[i] === 0 && hits(i)) return i
    }
  }
  if (near !== null) {
    let top = -1
    const reach = (near.maxR * s) / k + near.drift
    visitNear(near.grid, (px - tx) / k, (py - ty) / k, reach, i => {
      if (i > top && scene.hidden[i] === 0 && !scene.raisedNodes.has(i) && hits(i)) top = i
    })
    return top
  }
  for (let i = scene.count - 1; i >= 0; i--) {
    if (scene.hidden[i] !== 0 || scene.raisedNodes.has(i)) continue
    if (hits(i)) return i
  }
  return -1
}

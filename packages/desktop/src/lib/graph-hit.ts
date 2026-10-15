// Which node is under a screen point (docs/plans/graph-canvas.md): the
// topmost disc that contains it. A raised node draws above the rest, and a
// later node above an earlier one; a hidden node is never hit; a tag ring's
// interior counts, as its transparent SVG fill did. Labels take no pointer.

import { nodeScreenScale } from './graph-labels.js'
import type { GraphCamera, GraphScene } from './graph-scene.js'

export function nodeAt(scene: GraphScene, camera: GraphCamera, px: number, py: number): number {
  const { k, x: tx, y: ty } = camera
  const s = nodeScreenScale(k) * scene.nodeSize
  const hits = (i: number): boolean => {
    const dx = scene.x[i]! * k + tx - px
    const dy = scene.y[i]! * k + ty - py
    const sr = scene.r[i]! * s
    return dx * dx + dy * dy <= sr * sr
  }
  if (scene.raisedNodes.size > 0) {
    const raised = Array.from(scene.raisedNodes.keys())
    for (let j = raised.length - 1; j >= 0; j--) {
      const i = raised[j]!
      if (scene.hidden[i] === 0 && hits(i)) return i
    }
  }
  for (let i = scene.count - 1; i >= 0; i--) {
    if (scene.hidden[i] !== 0 || scene.raisedNodes.has(i)) continue
    if (hits(i)) return i
  }
  return -1
}

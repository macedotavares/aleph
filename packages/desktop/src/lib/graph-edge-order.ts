// The edges grouped for the GPU: by paint and dash, in the order each paint first
// appears (docs/plans/ea14-the-graph-at-a-million.md, EA14c).

import { NO_PAINT, type GraphScene } from './graph-scene.js'

/** A run of edges drawn together: solid ones of one paint, or the gradient ones. */
export interface EdgeGroup {
  /** The paint, or null for the gradient edges. */
  stroke: string | null
  dashed: boolean
  /** Into `order`. */
  start: number
  count: number
}

/**
 * The edges by paint: solid edges grouped by paint and dash, the dashed
 * groups first and then the rest, each in the order its paint first appears
 * by index, then every gradient edge by index. The dashed groups sit
 * together so their coverage gathers four to a pass (part 6, 2026-11-11);
 * the canvas took them in the order they first appeared, among the links.
 */
export function edgeOrder(scene: GraphScene): { order: Int32Array; groups: EdgeGroup[] } {
  // A group's key: its paint's index and its dash, the gradient edges last.
  // Counted, then each edge placed by its key, in index order.
  const { stroke, dashed, edgeCount } = scene
  const keys = 2 * scene.palette.length + 1
  const gradientKey = keys - 1
  const keyOf = (e: number) => (stroke[e] === NO_PAINT ? gradientKey : 2 * Number(stroke[e]) + (dashed[e] !== 0 ? 1 : 0))
  const count = new Int32Array(keys)
  const firstSeen: number[] = []
  for (let e = 0; e < edgeCount; e++) {
    const key = keyOf(e)
    const seen = Number(count[key])
    count[key] = seen + 1
    if (seen === 0 && key !== gradientKey) firstSeen.push(key)
  }
  const ordered = [...firstSeen.filter((k) => k % 2 === 1), ...firstSeen.filter((k) => k % 2 === 0)]
  if (Number(count[gradientKey]) > 0) ordered.push(gradientKey)
  const at = new Int32Array(keys)
  const groups: EdgeGroup[] = []
  let start = 0
  for (const key of ordered) {
    at[key] = start
    groups.push(
      key === gradientKey
        ? { stroke: null, dashed: false, start, count: Number(count[key]) }
        : { stroke: scene.palette[key >> 1] ?? null, dashed: key % 2 === 1, start, count: Number(count[key]) },
    )
    start += Number(count[key])
  }
  const order = new Int32Array(edgeCount)
  for (let e = 0; e < edgeCount; e++) {
    const key = keyOf(e)
    order[Number(at[key])] = e
    at[key] = Number(at[key]) + 1
  }
  return { order, groups }
}

// What a drop in the Graph loosens (E84): the nodes under it follow its
// disc, whatever the graph's size, and its neighbourhood by hops.

import { describe, expect, it } from 'vitest'
import { loosenedBy, nodesUnder, type DropGraph } from './graph-drop.js'

/** A square grid of `side` × `side` nodes, a unit apart, centred on the origin. */
function grid(side: number): { x: Float64Array; y: Float64Array; count: number } {
  const x = new Float64Array(side * side)
  const y = new Float64Array(side * side)
  for (let i = 0; i < side * side; i++) {
    x[i] = (i % side) - (side - 1) / 2
    y[i] = Math.floor(i / side) - (side - 1) / 2
  }
  return { x, y, count: side * side }
}

const none = () => false

describe('the nodes under a drop', () => {
  it('are those within the disc, its edge included', () => {
    const points = { x: [0, 3, 3.01, -3, 0], y: [0, 0, 0, 0, 3], count: 5 }
    expect(nodesUnder(points, { x: 0, y: 0, reach: 3 }, none)).toEqual([0, 1, 3, 4])
    expect(nodesUnder(points, { x: 3, y: 0, reach: 0.5 }, none)).toEqual([1, 2])
  })

  it('leave out the nodes skipped, and those past the count', () => {
    const points = { x: [0, 1, 2, 0], y: [0, 0, 0, 1], count: 3 }
    expect(nodesUnder(points, { x: 0, y: 0, reach: 5 }, (i) => i === 1)).toEqual([0, 2])
  })

  it('are as many in a grid of 100 nodes as in one of 10,000 around the same disc', () => {
    const disc = { x: 0, y: 0, reach: 2.2 }
    const small = grid(10)
    const large = grid(100)
    const places = (points: ReturnType<typeof grid>) =>
      nodesUnder(points, disc, none)
        .map((i) => `${String(points.x[i])},${String(points.y[i])}`)
        .sort()
    expect(places(small).length).toBeGreaterThan(10)
    expect(places(large)).toEqual(places(small))
  })
})

describe('what a drop loosens', () => {
  /** A chain 0–1–2–3–4 along a line, ten units apart, and a node 5 far from all of them. */
  function chain(hidden: (i: number) => boolean = none): DropGraph {
    const links = new Map([
      [0, [1]],
      [1, [0, 2]],
      [2, [1, 3]],
      [3, [2, 4]],
      [4, [3]],
    ])
    return {
      x: [0, 10, 20, 30, 40, 500],
      y: [0, 0, 0, 0, 0, 500],
      count: 6,
      hidden,
      eachNeighbour: (i, visit) => {
        for (const j of links.get(i) ?? []) visit(j)
      },
    }
  }

  it('frees a neighbour nearly whole, a neighbour’s neighbour softly, and no node further', () => {
    const { freed, under } = loosenedBy(chain(), 0, { x: 0, y: 0, reach: 1 }, 2000)
    expect([...freed]).toEqual([
      [1, 0.1],
      [2, 0.8],
    ])
    expect(under).toEqual([])
  })

  it('frees what lies under the drop, names it, and leaves a neighbour its own anchor', () => {
    // Node 0 dropped beside node 1 and node 3: one a neighbour, the other no relation within two hops.
    const graph = chain()
    const { freed, under } = loosenedBy(graph, 0, { x: 20, y: 0, reach: 12 }, 2000)
    expect(under).toEqual([1, 2, 3])
    expect(freed.get(1)).toBe(0.1)
    expect(freed.get(2)).toBe(0.8)
    expect(freed.get(3)).toBe(0.8)
    expect(freed.has(0)).toBe(false)
    expect(freed.has(4)).toBe(false)
  })

  it('holds a hidden node, and frees no more than the most asked', () => {
    const hidden = loosenedBy(
      chain((i) => i === 1),
      0,
      { x: 10, y: 0, reach: 1 },
      2000,
    )
    expect(hidden.freed.has(1)).toBe(false)
    expect(hidden.under).toEqual([])
    const capped = loosenedBy(chain(), 0, { x: 20, y: 0, reach: 12 }, 1)
    expect([...capped.freed.keys()]).toEqual([1])
    expect(capped.under).toEqual([1, 2, 3])
  })
})

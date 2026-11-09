import { describe, expect, it } from 'vitest'
import { DASHED_ALPHA, edgeAlpha, edgeOrder, SEARCH_EDGE_ALPHA } from './graph-gl.js'
import { createScene } from './graph-scene.js'

const GREY = 'rgb(100, 100, 100)'
const RED = 'rgb(200, 0, 0)'

// Six edges: grey, a gradient, red, grey dashed, grey, red dashed.
function scene() {
  const s = createScene(4, 6, 0.6)
  s.stroke = [GREY, null, RED, GREY, GREY, RED]
  s.dashed.set([0, 0, 0, 1, 0, 1])
  return s
}

describe('edgeOrder', () => {
  it('groups solid edges by paint and dash in the order each first appears, then the gradient ones', () => {
    const { order, groups } = edgeOrder(scene())
    expect([...order]).toEqual([0, 4, 2, 3, 5, 1])
    expect(groups.map(g => [g.stroke, g.dashed, g.start, g.count])).toEqual([
      [GREY, false, 0, 2],
      [RED, false, 2, 1],
      [GREY, true, 3, 1],
      [RED, true, 4, 1],
      [null, false, 5, 1],
    ])
  })

  it('makes no group for a kind of edge the scene lacks', () => {
    const s = createScene(2, 2, 0.6)
    s.stroke = [GREY, GREY]
    expect(edgeOrder(s).groups).toHaveLength(1)
  })
})

describe('edgeAlpha', () => {
  it('rests a tag edge at its opacity, lights it whole, and fades every edge under a search', () => {
    const s = scene()
    expect(edgeAlpha(s, 0, false)).toBe(1)
    expect(edgeAlpha(s, 3, false)).toBe(DASHED_ALPHA)
    expect(edgeAlpha(s, 3, true)).toBe(1)
    s.matches = new Set([0])
    expect(edgeAlpha(s, 0, false)).toBe(SEARCH_EDGE_ALPHA)
    expect(edgeAlpha(s, 3, true)).toBe(SEARCH_EDGE_ALPHA)
  })
})

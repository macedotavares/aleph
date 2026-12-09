import { describe, expect, it } from 'vitest'
import { edgeOrder } from './graph-edge-order.js'
import { DASHED_ALPHA, edgeAlpha, edgeSteps, nodeLists, SEARCH_EDGE_ALPHA } from './graph-gl.js'
import { createScene } from './graph-scene.js'
import { paintIds } from '../../test-support/scene-paints.js'
import { present } from '@aleph/shared'

const GREY = 'rgb(100, 100, 100)'
const RED = 'rgb(200, 0, 0)'

// Six edges: grey, a gradient, red, grey dashed, grey, red dashed.
function scene() {
  const s = createScene(4, 6, 0.6)
  s.stroke = paintIds(s, [GREY, null, RED, GREY, GREY, RED])
  s.dashed.set([0, 0, 0, 1, 0, 1])
  return s
}

describe('edgeOrder', () => {
  it('groups solid edges by paint and dash, the dashed first, each in the order its paint first appears, then the gradient ones', () => {
    const { order, groups } = edgeOrder(scene())
    expect([...order]).toEqual([3, 5, 0, 4, 2, 1])
    expect(groups.map(g => [g.stroke, g.dashed, g.start, g.count])).toEqual([
      [GREY, true, 0, 1],
      [RED, true, 1, 1],
      [GREY, false, 2, 2],
      [RED, false, 4, 1],
      [null, false, 5, 1],
    ])
  })

  it('makes no group for a kind of edge the scene lacks', () => {
    const s = createScene(2, 2, 0.6)
    s.stroke = paintIds(s, [GREY, GREY])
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

describe('edgeSteps', () => {
  it('gathers the groups under full opacity a channel each, laid down together, and draws the rest straight', () => {
    const { groups } = edgeOrder(scene())
    expect(edgeSteps(groups, false)).toEqual([
      { kind: 'clear' },
      { kind: 'cover', start: 0, count: 1, channel: 0 },
      { kind: 'cover', start: 1, count: 1, channel: 1 },
      { kind: 'lay', layers: [{ stroke: GREY, alpha: DASHED_ALPHA }, { stroke: RED, alpha: DASHED_ALPHA }] },
      { kind: 'draw', start: 2, count: 4 },
    ])
  })

  it('under a search, gathers every solid group, four to a pass', () => {
    const s = createScene(6, 6, 0.6)
    s.stroke = paintIds(s, ['a', 'b', 'c', 'd', 'e', null])
    const steps = edgeSteps(edgeOrder(s).groups, true)
    expect(steps.map(st => st.kind)).toEqual(['clear', 'cover', 'cover', 'cover', 'cover', 'lay', 'clear', 'cover', 'lay', 'draw'])
    const lays = steps.filter(st => st.kind === 'lay')
    expect(lays.map(l => l.layers.map(x => x.stroke))).toEqual([['a', 'b', 'c', 'd'], ['e']])
    expect(lays.every(l => l.layers.every(x => x.alpha === SEARCH_EDGE_ALPHA))).toBe(true)
  })
})

describe('nodeLists', () => {
  it('lists the tags, and the blocks past each radius in index order, the largest radius first, up to half the nodes', () => {
    const s = createScene(10, 0, 0.6)
    s.r.set([3, 28, 6, 3, 20, 10, 3, 3, 6, 28])
    s.tag[9] = 1
    const lists = nodeLists(s)
    const of = (l: { offset: number; count: number }) => [...lists.nodes.subarray(l.offset, l.offset + l.count)]
    expect(of(lists.tags)).toEqual([9])
    expect(lists.from.length).toBeGreaterThan(1)
    let last = Infinity
    for (const l of lists.from) {
      expect(l.radius).toBeLessThan(last)
      last = l.radius
      const nodes = of(l)
      expect(nodes).toEqual([...nodes].sort((a, b) => a - b))
      expect(nodes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => present(s.r[i]) >= l.radius))
      expect(nodes.length).toBeLessThanOrEqual(5)
    }
    expect(of(present(lists.from[0]))).toEqual([1])
  })
})

describe('a bent line (2026-11-14)', () => {
  it('passes a tenth of its length off its chord at its middle, to one side going from its source to its target', async () => {
    const { bentControl, GRAPH_BEND } = await import('./graph-gl.js')
    const mid = (xa: number, ya: number, xb: number, yb: number) => {
      const [cx, cy] = bentControl(xa, ya, xb, yb)
      // A quadratic curve's middle: a quarter of each end, half its control.
      return [(xa + xb) / 4 + cx / 2, (ya + yb) / 4 + cy / 2]
    }
    expect(GRAPH_BEND).toBe(0.1)
    expect(mid(0, 0, 100, 0)).toEqual([50, 10])
    // The other way round, it turns to the other side of the chord: the same way for its direction.
    expect(mid(100, 0, 0, 0)).toEqual([50, -10])
  })
})

import { describe, expect, it } from 'vitest'
import { nodeAt } from './graph-hit.js'
import { nodeScreenScale } from './graph-labels.js'
import { createScene } from './graph-scene.js'

// Three nodes on a line, the second one large and overlapping the third.
function scene() {
  const s = createScene(3, 0, 0.6)
  s.x.set([10, 50, 60])
  s.y.set([10, 10, 10])
  s.r.set([4, 12, 4])
  return s
}

describe('nodeAt', () => {
  it('finds the disc under the point through the camera', () => {
    const s = scene()
    const camera = { k: 2, x: 100, y: 20 }
    // Node 0 sits at (120, 40) on screen with a radius of 4 × nodeScreenScale(2).
    const sr = 4 * nodeScreenScale(2)
    expect(nodeAt(s, camera, 120, 40)).toBe(0)
    expect(nodeAt(s, camera, 120 + sr - 0.1, 40)).toBe(0)
    expect(nodeAt(s, camera, 120 + sr + 0.5, 40)).toBe(-1)
  })

  it('takes the later node where two overlap, and a raised one over both', () => {
    const s = scene()
    const camera = { k: 1, x: 0, y: 0 }
    // (58, 10) is inside node 1 (centre 50, r 12) and node 2 (centre 60, r 4).
    expect(nodeAt(s, camera, 58, 10)).toBe(2)
    s.raisedNodes.set(1, { lit: true, t: 1 })
    expect(nodeAt(s, camera, 58, 10)).toBe(1)
  })

  it('skips a hidden node', () => {
    const s = scene()
    const camera = { k: 1, x: 0, y: 0 }
    s.hidden[2] = 1
    expect(nodeAt(s, camera, 58, 10)).toBe(1)
    s.hidden[1] = 1
    expect(nodeAt(s, camera, 58, 10)).toBe(-1)
  })

  it('follows the size slider', () => {
    const s = scene()
    const camera = { k: 1, x: 0, y: 0 }
    expect(nodeAt(s, camera, 10 + 6, 10)).toBe(-1)
    s.nodeSize = 2
    expect(nodeAt(s, camera, 10 + 6, 10)).toBe(0)
  })
})

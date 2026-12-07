import { describe, expect, it } from 'vitest'
import { buildGrid } from './graph-grid.js'
import { nodeAt } from './graph-hit.js'
import { nodeScreenScale } from './graph-labels.js'
import { createScene } from './graph-scene.js'
import { present } from '@aleph/shared'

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

  it('finds through a grid of the places what testing every node finds, the layout moved since', () => {
    let seed = 9
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let run = 0; run < 40; run++) {
      const n = 50 + Math.floor(random() * 400)
      const spread = 50 + random() * 3000
      const s = createScene(n, 0, 0.6)
      let maxR = 0
      for (let i = 0; i < n; i++) {
        s.x[i] = random() * spread
        s.y[i] = random() * spread
        s.r[i] = 2 + random() * 14
        maxR = Math.max(maxR, present(s.r[i]))
        if (random() < 0.1) s.hidden[i] = 1
        if (random() < 0.05) s.raisedNodes.set(i, { lit: true, t: 1 })
      }
      s.nodeSize = present([1, 0.5, 2][run % 3])
      const grid = buildGrid(s.x, s.y, n, 2 * maxR * s.nodeSize * (0.2 + random() * 2))
      // The layout moves on: some nodes far, most a little.
      let drift = 0
      for (let i = 0; i < n; i++) {
        const far = random() < 0.05 ? 200 : 3
        const dx = (random() - 0.5) * far
        const dy = (random() - 0.5) * far
        s.x[i] = (s.x[i] ?? 0) + dx
        s.y[i] = (s.y[i] ?? 0) + dy
        drift = Math.max(drift, Math.abs(dx), Math.abs(dy))
      }
      const camera = { k: 0.2 + random() * 6, x: (random() - 0.5) * 400, y: (random() - 0.5) * 400 }
      for (let q = 0; q < 300; q++) {
        // Points at nodes and around them, and anywhere.
        const i = Math.floor(random() * n)
        const near = random() < 0.7
        const px = near ? present(s.x[i]) * camera.k + camera.x + (random() - 0.5) * 30 : random() * 2000
        const py = near ? present(s.y[i]) * camera.k + camera.y + (random() - 0.5) * 30 : random() * 2000
        expect(nodeAt(s, camera, px, py, { grid, drift, maxR })).toBe(nodeAt(s, camera, px, py))
      }
    }
  })
})

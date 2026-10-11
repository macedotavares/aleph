import { describe, expect, it } from 'vitest'
import { FAR_GRID, farPlace, centroidOf } from './graph-far-plane.js'

const view = { width: 1000, height: 600 }

describe('the far plane behind the graph', () => {
  it('puts the glow behind the graph when the graph is centred', () => {
    // The camera puts the world's origin, the centroid, at the view's centre.
    const { glow } = farPlace({ k: 1, x: 500, y: 300 }, { x: 0, y: 0 }, view, false)
    expect(glow).toEqual({ x: 500, y: 300, scale: 1 })
  })

  it('moves a quarter as far as a pan, the glow after the graph', () => {
    const at = farPlace({ k: 1, x: 500, y: 300 }, { x: 0, y: 0 }, view, false)
    const panned = farPlace({ k: 1, x: 900, y: 300 }, { x: 0, y: 0 }, view, false)
    expect(panned.glow.x - at.glow.x).toBe(100)
    expect(panned.glow.y).toBe(at.glow.y)
  })

  it('keeps the dot layer within one tile left of and above the view, at any pan', () => {
    for (const x of [-12345, -1, 0, 7, 500, 98765]) {
      for (const k of [0.2, 1, 16]) {
        const { dots } = farPlace({ k, x, y: x / 3 }, null, view, false)
        const tile = FAR_GRID * dots.scale
        expect(dots.x).toBeGreaterThanOrEqual(-tile - 1e-9)
        expect(dots.x).toBeLessThanOrEqual(0)
        expect(dots.y).toBeGreaterThanOrEqual(-tile - 1e-9)
        expect(dots.y).toBeLessThanOrEqual(0)
      }
    }
  })

  it('scales by a damped power of the zoom', () => {
    expect(farPlace({ k: 16, x: 0, y: 0 }, null, view, false).dots.scale).toBeCloseTo(2)
    expect(farPlace({ k: 1, x: 0, y: 0 }, null, view, false).dots.scale).toBe(1)
  })

  it('holds still under Reduce Motion', () => {
    const still = farPlace({ k: 4, x: 777, y: -50 }, { x: 10, y: 10 }, view, true)
    expect(still).toEqual({ dots: { x: 0, y: 0, scale: 1 }, glow: { x: 500, y: 300, scale: 1 } })
  })

  it('takes the centroid of the placed nodes', () => {
    expect(centroidOf([{ x: 0, y: 0 }, { x: 10, y: 20 }, { x: undefined, y: 5 }])).toEqual({ x: 5, y: 10 })
    expect(centroidOf([])).toBeNull()
  })
})

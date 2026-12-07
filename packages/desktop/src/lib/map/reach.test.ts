import { describe, expect, it } from 'vitest'
import { reachCircle } from './reach.js'
import { present } from '@aleph/shared'

/** The haversine, in meters. */
function meters(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

describe('reachCircle', () => {
  it('puts every corner the radius from the place, and closes the ring', () => {
    const casa: [number, number] = [-8.6106, 41.1652]
    for (const radius of [150, 1_000, 500_000]) {
      const ring = present(reachCircle(casa[1], casa[0], radius).geometry.coordinates[0])
      expect(ring).toHaveLength(65)
      expect(ring[0]).toEqual(ring[64])
      for (const corner of ring) expect(meters(casa, corner as [number, number])).toBeCloseTo(radius, -1)
    }
  })

  it('stays a point at no radius, for the first frame it grows from', () => {
    const ring = present(reachCircle(41.1652, -8.6106, 0).geometry.coordinates[0])
    for (const corner of ring) expect(corner[0]).toBeCloseTo(-8.6106, 6)
  })
})

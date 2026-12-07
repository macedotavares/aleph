import { present } from '@aleph/shared'
// A place's reach on the Map (docs/plans/map-section.md, part 2): the circle
// around its point, as far as its radius, drawn under the selected pin.

/** A GeoJSON polygon feature, as MapLibre takes it. */
export interface ReachFeature {
  type: 'Feature'
  properties: Record<string, never>
  geometry: { type: 'Polygon'; coordinates: Array<Array<[number, number]>> }
}

const EARTH_M = 6_371_000

/** The point `meters` from (lat, lon) along `bearing` (radians from north), on the sphere. */
function destination(lat: number, lon: number, meters: number, bearing: number): [number, number] {
  const rad = Math.PI / 180
  const d = meters / EARTH_M
  const φ1 = lat * rad
  const λ1 = lon * rad
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(bearing))
  const λ2 = λ1 + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2))
  return [((λ2 / rad + 540) % 360) - 180, φ2 / rad]
}

/** The circle of `meters` around (lat, lon), as a polygon of `steps` sides, [lon, lat] as GeoJSON has it. */
export function reachCircle(lat: number, lon: number, meters: number, steps = 64): ReachFeature {
  const ring: Array<[number, number]> = []
  for (let i = 0; i < steps; i++) ring.push(destination(lat, lon, Math.max(0, meters), (i / steps) * 2 * Math.PI))
  ring.push(present(ring[0]))
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}

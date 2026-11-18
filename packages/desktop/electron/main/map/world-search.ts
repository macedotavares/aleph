// The map's search of the world (docs/plans/map-section.md, part 4): Photon,
// komoot's search of OpenStreetMap's places, asked only after a yes (the
// line in the map's search, Settings › Places › Map). What you type goes,
// with the map's centre to about a kilometre so the places near it come
// first, and a generic client name; nothing of your notes or places does.

import type { WorldGrain, WorldPlace } from '@aleph/shared'

/** Photon's address; a test's stand-in replaces it (`ALEPH_PHOTON_URL`). */
export function photonBase(): string {
  return process.env['ALEPH_PHOTON_URL'] ?? 'https://photon.komoot.io'
}

/** The languages Photon names places in; any other gets the place's own name. */
const PHOTON_LANGUAGES = new Set(['en', 'de', 'fr'])

/** How many places of the world a search lists. */
const LIMIT = 6

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] }
  properties?: Record<string, unknown>
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined)

/** "train_station" as "Train station". */
function humanize(word: string): string {
  const spaced = word.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** A feature's grain and its kind's words, by Photon's own `type` first. */
function grainOf(p: Record<string, unknown>): { grain: WorldGrain; kind: string } {
  const type = text(p['type'])
  const key = text(p['osm_key'])
  const value = text(p['osm_value'])
  switch (type) {
    case 'country':
      return { grain: 'country', kind: 'Country' }
    case 'state':
      return { grain: 'country', kind: 'Region' }
    case 'county':
      return { grain: 'city', kind: 'County' }
    case 'city':
      return { grain: 'city', kind: value === 'town' ? 'Town' : value === 'village' ? 'Village' : 'City' }
    case 'district':
    case 'locality':
      return { grain: 'neighbourhood', kind: 'Neighbourhood' }
    case 'street':
      return { grain: 'street', kind: 'Street' }
  }
  if (key === 'place' && (value === 'suburb' || value === 'neighbourhood' || value === 'quarter')) return { grain: 'neighbourhood', kind: 'Neighbourhood' }
  return { grain: 'other', kind: humanize(value !== undefined && value !== 'yes' ? value : (key ?? 'place')) }
}

/** Photon's answer as places of the world, each named, placed, and said what and where it is. */
export function worldPlacesFrom(body: unknown): WorldPlace[] {
  const features = (body as { features?: PhotonFeature[] } | null)?.features
  if (!Array.isArray(features)) return []
  return features.flatMap((f): WorldPlace[] => {
    const p = f.properties ?? {}
    const name = text(p['name'])
    const [lon, lat] = f.geometry?.coordinates ?? []
    if (name === undefined || typeof lat !== 'number' || typeof lon !== 'number') return []
    const { grain, kind } = grainOf(p)
    const town = text(p['city']) ?? text(p['county'])
    const where = grain === 'country' ? '' : (town !== undefined && town !== name ? town : (text(p['country']) ?? ''))
    return [{ name, lat, lon, grain, kind, where }]
  })
}

/** The places of the world `query` names, near `near`, in `locale`'s language where Photon has it. */
export async function searchWorld(
  query: string,
  near: { lat: number; lon: number } | null,
  locale: string,
  fetchJson: (url: string, headers: Record<string, string>) => Promise<unknown>,
  userAgent: string,
): Promise<WorldPlace[]> {
  const q = query.trim()
  if (q === '') return []
  const params = new URLSearchParams({ q, limit: String(LIMIT) })
  const lang = locale.split(/[-_]/)[0]?.toLowerCase() ?? ''
  if (PHOTON_LANGUAGES.has(lang)) params.set('lang', lang)
  // The map's centre to about a kilometre: enough to rank what's near first.
  if (near !== null) {
    params.set('lat', near.lat.toFixed(2))
    params.set('lon', near.lon.toFixed(2))
  }
  return worldPlacesFrom(await fetchJson(`${photonBase()}/api/?${params.toString()}`, { 'User-Agent': userAgent }))
}

// The map's search of the world (docs/plans/map-section.md, part 4):
// Photon's answer read as places, and a place of the world added to yours,
// with the places above it made once each; a pick on a place you have, by
// its name or a name it had before a rename (rule 12), takes it.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { present, type WorldPlace } from '@aleph/shared'
import { SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { searchWorld, worldPlacesFrom } from '../map/world-search.js'
import { loadWorkspace } from '../org-sync/load.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { readPins } from './place-pins.js'
import { addWorldPlace, placeFor, type Lookup } from './places.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-world-places-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const lookup: Lookup = async () => ({ neighbourhood: 'Vitória', city: 'Porto', country: 'Portugal', address: 'Rua de São Bento da Vitória' })
const TOWER: WorldPlace = { name: 'Torre dos Clérigos', lat: 41.1457, lon: -8.6146, grain: 'other', kind: 'Tower', where: 'Porto' }
const pins = () => new Map(readPins(ctx()).map((p) => [p.name, p]))

describe("Photon's answer", () => {
  it('reads each place with its grain, its kind and where it is', () => {
    const places = worldPlacesFrom({
      features: [
        { geometry: { coordinates: [139.69, 35.68] }, properties: { name: 'Tokyo', type: 'city', osm_key: 'place', osm_value: 'city', country: 'Japan' } },
        { geometry: { coordinates: [-8.61, 41.15] }, properties: { name: 'Café Majestic', type: 'house', osm_key: 'amenity', osm_value: 'cafe', city: 'Porto', country: 'Portugal' } },
        { geometry: { coordinates: [-8.62, 41.16] }, properties: { name: 'Cedofeita', type: 'district', city: 'Porto', country: 'Portugal' } },
        { geometry: { coordinates: [-8.13, 39.66] }, properties: { name: 'Portugal', type: 'country', country: 'Portugal' } },
        { geometry: { coordinates: [-8.6, 41.1] }, properties: { name: 'Estação de São Bento', osm_key: 'railway', osm_value: 'train_station', city: 'Porto' } },
        { properties: { name: 'nowhere' } },
      ],
    })
    expect(places.map(({ name, grain, kind, where }) => [name, grain, kind, where])).toEqual([
      ['Tokyo', 'city', 'City', 'Japan'],
      ['Café Majestic', 'other', 'Cafe', 'Porto'],
      ['Cedofeita', 'neighbourhood', 'Neighbourhood', 'Porto'],
      ['Portugal', 'country', 'Country', ''],
      ['Estação de São Bento', 'other', 'Train station', 'Porto'],
    ])
  })

  it('sends what was typed and the map’s centre to about a kilometre, and a plain client name', async () => {
    const asked: Array<{ url: string; headers: Record<string, string> }> = []
    await searchWorld('clérigos', { lat: 41.165234, lon: -8.610612 }, 'pt-PT', async (url, headers) => {
      asked.push({ url, headers })
      return { features: [] }
    }, 'Aleph')
    const url = new URL(present(asked[0]).url)
    expect(url.searchParams.get('q')).toBe('clérigos')
    expect([url.searchParams.get('lat'), url.searchParams.get('lon')]).toEqual(['41.17', '-8.61'])
    // Photon names places in English, German and French; Portuguese gets each place's own name.
    expect(url.searchParams.has('lang')).toBe(false)
    expect(present(asked[0]).headers).toEqual({ 'User-Agent': 'Aleph' })
  })
})

describe('a place of the world added to yours', () => {
  it('makes it with the places above it, once each, at its grain’s reach', async () => {
    const added = await addWorldPlace(ctx(), TOWER, lookup)
    expect(added.made).toHaveLength(4)
    expect(added.made.at(-1)).toBe(added.id)
    const p = pins()
    expect(p.get('Torre dos Clérigos')).toMatchObject({ lat: 41.1457, lon: -8.6146, radius: 150, within: present(p.get('Vitória')).id })
    expect(present(p.get('Vitória')).within).toBe(present(p.get('Porto')).id)
    expect(present(p.get('Porto')).within).toBe(present(p.get('Portugal')).id)

    // Another in Porto makes only itself; a city's own reach is its grain's.
    const majestic = await addWorldPlace(ctx(), { ...TOWER, name: 'Café Majestic', lat: 41.147, lon: -8.6067 }, lookup)
    expect(majestic.made).toEqual([majestic.id])
    const lisboa = await addWorldPlace(ctx(), { name: 'Lisboa', lat: 38.72, lon: -9.14, grain: 'city', kind: 'City', where: 'Portugal' }, async () => ({ city: 'Lisboa', country: 'Portugal' }))
    expect(lisboa.made).toEqual([lisboa.id])
    expect(pins().get('Lisboa')).toMatchObject({ radius: 10_000, within: present(p.get('Portugal')).id })
  })

  it('takes a place you have by its name, or by the name it had before you renamed it, and makes nothing', async () => {
    const aleixo = present(await placeFor(ctx(), { lat: 41.1652, lon: -8.6106, accuracy: 10 }, 'neighbourhood', async () => ({ neighbourhood: 'Aleixo', city: 'Porto', country: 'Portugal' })))
    const before = readPins(ctx()).length
    expect(await addWorldPlace(ctx(), { ...TOWER, name: 'Aleixo', lat: 41.165, lon: -8.611 }, lookup)).toEqual({ id: aleixo, made: [] })
    updateBlock(ctx(), aleixo, 'Bairro do Aleixo', null, { labels: 'now' })
    expect(await addWorldPlace(ctx(), { ...TOWER, name: 'Aleixo', lat: 41.165, lon: -8.611 }, lookup)).toEqual({ id: aleixo, made: [] })
    // A place of that name far off is another place.
    const far = await addWorldPlace(ctx(), { ...TOWER, name: 'Aleixo', lat: -30.03, lon: -51.22 }, async () => ({ city: 'Porto Alegre', country: 'Brasil' }))
    expect(far.id).not.toBe(aleixo)
    expect(readPins(ctx()).length).toBeGreaterThan(before)
  })
})

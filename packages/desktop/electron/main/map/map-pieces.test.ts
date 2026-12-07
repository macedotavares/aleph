import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { VectorTile } from '@mapbox/vector-tile'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { PbfReader } from 'pbf'
import { TileCutter } from './tile-cut.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { present, type MapDetail } from '@aleph/shared'
import { prepareArchive } from './map-archive.js'
import { MapPieces, STALE_MS, pieceOf, type FetchWeb, type WebAnswer } from './map-pieces.js'

const BASE = 'https://stand-in.test'
const TEMPLATE = `${BASE}/planet/w1/{z}/{x}/{y}.pbf`

let dir: string
let worldPath: string
let keptPath: string
let open: MapPieces[] = []

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-map-pieces-'))
  worldPath = join(dir, 'world.db')
  keptPath = join(dir, 'map-pieces.db')
  // A world of two tiles and one font range.
  const world = new Database(worldPath)
  prepareArchive(world)
  world.prepare('INSERT INTO tiles VALUES (?, ?, ?, ?, 0, 0)').run(0, 0, 0, gzipSync(Buffer.from('world 0/0/0')))
  world.prepare('INSERT INTO tiles VALUES (?, ?, ?, ?, 0, 0)').run(5, 15, 12, Buffer.alloc(0))
  world.prepare('INSERT INTO files VALUES (?, ?, 1, 0, 0)').run('fonts/Noto Sans Regular/0-255.pbf', gzipSync(Buffer.from('glyphs 0-255')))
  world.close()
})

afterEach(() => {
  for (const pieces of open) pieces.close()
  open = []
  rmSync(dir, { recursive: true, force: true })
})

/** A stand-in for the web: answers by URL, counts the asks, and keeps how many ran at once. */
function web(answer: (url: string) => WebAnswer | Promise<WebAnswer> = (url) => ({ status: 200, body: Buffer.from(`web ${url}`) })) {
  const asked: string[] = []
  let running = 0
  let most = 0
  const fetchWeb: FetchWeb = async (url) => {
    asked.push(url)
    running++
    most = Math.max(most, running)
    try {
      if (url === `${BASE}/planet`) return { status: 200, body: Buffer.from(JSON.stringify({ tiles: [TEMPLATE] })) }
      return await answer(url)
    } finally {
      running--
    }
  }
  return { fetchWeb, asked, most: () => most }
}

/** A web that fails the test when asked. */
const noWeb: FetchWeb = (url) => {
  throw new Error(`the map asked the web for ${url} without a yes`)
}

function pieces(detail: MapDetail, fetchWeb: FetchWeb, extra: { now?: () => number; capBytes?: number; world?: string | null } = {}): MapPieces {
  const made = new MapPieces({ worldPath: extra.world === undefined ? worldPath : extra.world, keptPath, detail: () => detail, fetchWeb, base: BASE, userAgent: 'Aleph/test', ...(extra.now ? { now: extra.now } : {}), ...(extra.capBytes ? { capBytes: extra.capBytes } : {}) })
  open.push(made)
  return made
}

const tile = (z: number, x: number, y: number) => ({ kind: 'tile' as const, z, x, y })

describe('pieceOf', () => {
  it('reads tiles, fonts and the icons, and nothing else', () => {
    expect(pieceOf('aleph-map://tiles/3/4/2.pbf')).toEqual(tile(3, 4, 2))
    expect(pieceOf('aleph-map://fonts/Noto%20Sans%20Bold/256-511.pbf')).toEqual({ kind: 'file', path: 'fonts/Noto Sans Bold/256-511.pbf' })
    expect(pieceOf('aleph-map://sprites/ofm@2x.png')).toEqual({ kind: 'file', path: 'sprites/ofm@2x.png' })
    expect(pieceOf('aleph-map://tiles/3/8/2.pbf')).toBeNull()
    expect(pieceOf('aleph-map://tiles/15/0/0.pbf')).toBeNull()
    expect(pieceOf('aleph-map://fonts/a%2Fb/0-255.pbf')).toBeNull()
    expect(pieceOf('aleph-map://sprites/other.json')).toBeNull()
    expect(pieceOf('aleph-map://elsewhere/x')).toBeNull()
  })
})

describe('MapPieces', () => {
  it('answers from the built-in world first, unzipped, with no web', async () => {
    const map = pieces('web', noWeb)
    expect((await map.piece(tile(0, 0, 0)))?.data.toString()).toBe('world 0/0/0')
    expect((await map.piece(tile(5, 15, 12)))?.data.length).toBe(0)
    expect((await map.piece({ kind: 'file', path: 'fonts/Noto Sans Regular/0-255.pbf' }))?.data.toString()).toBe('glyphs 0-255')
  })

  it('asks the web for nothing until a yes', async () => {
    for (const detail of ['unasked', 'offline'] as const) {
      const map = pieces(detail, noWeb)
      expect(await map.piece(tile(8, 120, 98))).toBeNull()
      expect(await map.piece({ kind: 'file', path: 'fonts/Noto Sans Regular/1536-1791.pbf' })).toBeNull()
    }
  })

  it('fetches past the world on a yes, keeps it, and answers it again with no request', async () => {
    const stand = web()
    const map = pieces('web', stand.fetchWeb)
    const first = await map.piece(tile(8, 120, 98))
    expect(first?.data.toString()).toBe(`web ${BASE}/planet/w1/8/120/98.pbf`)
    expect(stand.asked).toEqual([`${BASE}/planet`, `${BASE}/planet/w1/8/120/98.pbf`])
    expect(map.keptSummary().pieces).toBe(1)
    map.close()
    open = []
    // Kept on disk: a new session draws it with no network at all.
    const again = pieces('web', noWeb)
    expect((await again.piece(tile(8, 120, 98)))?.data.toString()).toBe(`web ${BASE}/planet/w1/8/120/98.pbf`)
    // And with the yes taken back, what's kept still draws.
    const declined = pieces('offline', noWeb)
    expect((await declined.piece(tile(8, 120, 98)))?.data.toString()).toBe(`web ${BASE}/planet/w1/8/120/98.pbf`)
  })

  it('keeps a tile the web has none of as empty, and never asks for it again', async () => {
    const stand = web(() => ({ status: 404, body: null }))
    const map = pieces('web', stand.fetchWeb)
    expect((await map.piece(tile(9, 1, 1)))?.data.length).toBe(0)
    expect((await map.piece(tile(9, 1, 1)))?.data.length).toBe(0)
    expect(stand.asked.filter((u) => u.endsWith('/9/1/1.pbf'))).toHaveLength(1)
  })

  it('fetches fonts and icons the world lacks, through the same path', async () => {
    const stand = web()
    const map = pieces('web', stand.fetchWeb)
    expect((await map.piece({ kind: 'file', path: 'fonts/Noto Sans Regular/1536-1791.pbf' }))?.data.toString()).toBe(`web ${BASE}/fonts/Noto%20Sans%20Regular/1536-1791.pbf`)
    expect((await map.piece({ kind: 'file', path: 'sprites/ofm@2x.png' }))?.data.toString()).toBe(`web ${BASE}/sprites/ofm_f384/ofm@2x.png`)
  })

  it('answers a stale piece at once and asks for it again behind it', async () => {
    let now = 1_000_000
    const stand = web()
    const map = pieces('web', stand.fetchWeb, { now: () => now })
    await map.piece(tile(8, 1, 1))
    now += STALE_MS + 1
    const stale = await map.piece(tile(8, 1, 1))
    expect(stale?.data.toString()).toBe(`web ${BASE}/planet/w1/8/1/1.pbf`)
    await new Promise((r) => setTimeout(r, 10))
    expect(stand.asked.filter((u) => u.endsWith('/8/1/1.pbf'))).toHaveLength(2)
  })

  it('asks the web at most four at a time, and once for a piece asked twice at once', async () => {
    const stand = web(async (url) => {
      await new Promise((r) => setTimeout(r, 5))
      return { status: 200, body: Buffer.from(url) }
    })
    const map = pieces('web', stand.fetchWeb)
    await Promise.all([...Array.from({ length: 12 }, (_, i) => map.piece(tile(10, i, 0))), map.piece(tile(10, 0, 0))])
    expect(stand.most()).toBeLessThanOrEqual(4)
    expect(stand.asked.filter((u) => u.endsWith('/10/0/0.pbf'))).toHaveLength(1)
  })

  it('holds the store under its cap, letting the pieces unused longest go', async () => {
    let now = 1_000
    // It gzips small, so the size of one kept piece is read from the store.
    const piece = Buffer.alloc(10_000, 1)
    const stand = web(() => ({ status: 200, body: Buffer.concat([piece, Buffer.from(String(now))]) }))
    const map = pieces('web', stand.fetchWeb, { now: () => now, capBytes: 400 })
    const sizeOfOne = (await map.piece(tile(8, 0, 0)), map.keptSummary().bytes)
    const fits = Math.floor(400 / sizeOfOne)
    expect(fits).toBeGreaterThan(2)
    for (let i = 1; i < fits; i++) {
      now += 1_000
      await map.piece(tile(8, i, 0))
    }
    // The first is drawn again, so the second is now the one unused longest.
    now += 1_000
    await map.piece(tile(8, 0, 0))
    now += 1_000
    await map.piece(tile(8, fits + 5, 0))
    expect(map.keptSummary().bytes).toBeLessThanOrEqual(400)
    const asked = stand.asked.length
    await map.piece(tile(8, 0, 0))
    expect(stand.asked.length).toBe(asked)
    await map.piece(tile(8, 1, 0))
    expect(stand.asked.length).toBe(asked + 1)
  })

  it('clears what it keeps; the built-in world stays', async () => {
    const map = pieces('web', web().fetchWeb)
    await map.piece(tile(8, 3, 3))
    expect(map.clear()).toEqual({ pieces: 0, bytes: 0 })
    expect((await map.piece(tile(0, 0, 0)))?.data.toString()).toBe('world 0/0/0')
  })

  it('draws with no built-in world, from what it keeps', async () => {
    const map = pieces('offline', noWeb, { world: join(dir, 'missing.db') })
    expect(await map.piece(tile(0, 0, 0))).toBeNull()
  })
})

/** The tile at a zoom holding a point, as MapLibre counts them. */
function tileOf(lat: number, lon: number, z: number): { z: number; x: number; y: number } {
  const n = 2 ** z
  const rad = (lat * Math.PI) / 180
  return { z, x: Math.floor(((lon + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n) }
}

describe('a piece cut from the built-in world, the web out of reach (part 5)', () => {
  it('draws the coast and the roads under Porto, coarse, and says the map is offline until the web answers', async () => {
    // A built-in zoom-5 piece over Portugal: the sea west of 8.65° W, and a road through Porto.
    const parent = tileOf(41.15, -8.61, 5)
    const sea = { type: 'Feature', properties: { class: 'ocean' }, geometry: { type: 'Polygon', coordinates: [[[-11, 40], [-8.65, 40], [-8.65, 43], [-11, 43], [-11, 40]]] } }
    const road = { type: 'Feature', properties: { class: 'motorway' }, geometry: { type: 'LineString', coordinates: [[-8.7, 41.0], [-8.5, 41.3]] } }
    const layer = (feature: object) => present(new GeoJSONVT({ type: 'FeatureCollection', features: [feature] } as GeoJSON.FeatureCollection, { maxZoom: 5, indexMaxZoom: 5 }).getTile(parent.z, parent.x, parent.y))
    const world = new Database(worldPath)
    world.prepare('DELETE FROM tiles WHERE z = ? AND x = ? AND y = ?').run(parent.z, parent.x, parent.y)
    world.prepare('INSERT INTO tiles VALUES (?, ?, ?, ?, 0, 0)').run(parent.z, parent.x, parent.y, gzipSync(fromGeojsonVt({ water: layer(sea), transportation: layer(road) }, { version: 2, extent: 4096 })))
    world.close()

    const said: boolean[] = []
    let up = false
    const fetchWeb: FetchWeb = async (url) => {
      if (!up) throw new Error('net::ERR_INTERNET_DISCONNECTED')
      if (url === `${BASE}/planet`) return { status: 200, body: Buffer.from(JSON.stringify({ tiles: [TEMPLATE] })) }
      return { status: 200, body: Buffer.from('a web piece') }
    }
    const made = new MapPieces({
      worldPath, keptPath, detail: () => 'web', fetchWeb, base: BASE, userAgent: 'Aleph/test',
      cut: async (gz, pz, px, py, z, x, y) => Buffer.from(new TileCutter(gunzipSync(gz), pz, px, py).cut(z, x, y)),
      onOffline: (offline) => said.push(offline),
    })
    open.push(made)
    const porto = tileOf(41.15, -8.61, 8)
    const piece = present(await made.piece({ kind: 'tile', ...porto }))
    expect(piece.coarse).toBe(true)
    expect(said).toEqual([true])
    const tile = new VectorTile(new PbfReader(piece.data))
    expect(Object.keys(tile.layers).sort()).toEqual(['transportation', 'water'])
    for (const name of ['water', 'transportation']) {
      const feature = present(tile.layers[name]).feature(0)
      expect(feature.properties['class']).toBe(name === 'water' ? 'ocean' : 'motorway')
      for (const ring of feature.loadGeometry()) for (const p of ring) {
        expect(p.x).toBeGreaterThanOrEqual(-64)
        expect(p.x).toBeLessThanOrEqual(4096 + 64)
        expect(p.y).toBeGreaterThanOrEqual(-64)
        expect(p.y).toBeLessThanOrEqual(4096 + 64)
      }
    }
    // Nothing cut is kept: back on the web, the same piece is the web's own.
    up = true
    expect(present(await made.piece({ kind: 'tile', ...porto })).data.toString()).toBe('a web piece')
    expect(said).toEqual([true, false])
  })
})

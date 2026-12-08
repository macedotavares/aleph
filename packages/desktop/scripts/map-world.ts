// The built-in world (docs/plans/map-section.md, The drawing): OpenFreeMap's
// tiles for zooms 0 to 5, the whole world down to a country filling the
// window, 1,365 pieces, with the label fonts for Latin, Greek and Cyrillic and
// the style's icons, in one archive, `build/map/world.db` (gitignored), which
// electron-builder copies into the app. Countries, coasts and big cities then
// draw with no network.
//
// Two steps. The fetch keeps what OpenFreeMap served in `build/map/served.db`,
// once per machine: inside their rule for offline copies (terms of
// 2026-10-14), 4 requests at a time, a User-Agent naming the app; `--fresh`
// fetches again, at a release. The build then writes the world from it and the
// style the app draws (`src/map/styles/light.json`): a tile of zoom 0 to 4 is
// drawn only until the next zoom, so it keeps only the features some layer of
// the style draws there (a zoom-2 tile holds 11,000 state labels the style
// draws from zoom 5); zoom 5's tiles stay whole, since past 5 the map draws
// them larger. Prints the size; past 60 MB it stops, for the plan to be
// weighed again with the numbers.
//
//   pnpm map:world [--fresh]

import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile'
import { featureFilter, type FilterSpecification } from '@maplibre/maplibre-gl-style-spec'
import { fromVectorTileJs } from '@maplibre/vt-pbf'
import Database from 'better-sqlite3'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'
import { PbfReader } from 'pbf'
import { MAP_BUILT_IN_MAX_ZOOM, present } from '@aleph/shared'
import { prepareArchive } from '../electron/main/map/map-archive.js'
import { BUILT_IN_RANGES, FONTS, MAX_REQUESTS, SPRITE_FILES, SPRITE_PATH, TILE_INDEX_PATH, fontPath, fontUrl, openFreeMapBase, tileUrl } from '../electron/main/map/openfreemap.js'

const here = dirname(fileURLToPath(import.meta.url))
const dir = join(here, '..', 'build', 'map')
const served = join(dir, 'served.db')
const target = join(dir, 'world.db')
const STYLE = join(here, '..', 'src', 'map', 'styles', 'light.json')
const fresh = process.argv.includes('--fresh')
const LIMIT_MB = 60

mkdirSync(dir, { recursive: true })
if (!existsSync(served) || fresh) await fetchServed()
if (existsSync(target) && !fresh && statSync(target).mtimeMs > Math.max(statSync(served).mtimeMs, statSync(STYLE).mtimeMs)) {
  console.log(`map:world: ${target} is there (${(statSync(target).size / 1e6).toFixed(1)} MB), newer than the fetch and the style.`)
} else {
  buildWorld()
}

/** What OpenFreeMap serves, kept as served (gzipped), at most MAX_REQUESTS at a time. */
async function fetchServed(): Promise<void> {
  const version = (JSON.parse(readFileSync(join(here, '..', '..', '..', 'package.json'), 'utf8')) as { version: string }).version
  const headers = { 'User-Agent': `Aleph/${version} (built-in world)` }
  const base = openFreeMapBase()
  const get = async (url: string): Promise<Buffer | null> => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url, { headers })
        if (res.status === 204 || res.status === 404) return null
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return Buffer.from(await res.arrayBuffer())
      } catch (err) {
        if (attempt === 3) throw new Error(`${url}: ${(err as Error).message}`, { cause: err })
        await new Promise((r) => setTimeout(r, 1000 * attempt))
      }
    }
  }
  const pool = async <T>(jobs: T[], run: (job: T) => Promise<void>): Promise<void> => {
    let next = 0
    await Promise.all(Array.from({ length: MAX_REQUESTS }, async () => {
      while (next < jobs.length) await run(present(jobs[next++]))
    }))
  }

  const index = JSON.parse(present(await get(`${base}${TILE_INDEX_PATH}`)).toString('utf8')) as { tiles: string[]; version: string; attribution: string }
  const template = present(index.tiles[0])
  const partial = `${served}.partial`
  rmSync(partial, { force: true })
  const db = new Database(partial)
  prepareArchive(db)
  const now = Date.now()
  const putTile = db.prepare('INSERT INTO tiles (z, x, y, data, fetched_at, used_at) VALUES (?, ?, ?, ?, ?, ?)')
  const putFile = db.prepare('INSERT INTO files (path, data, gzipped, fetched_at, used_at) VALUES (?, ?, ?, ?, ?)')
  const tiles: Array<[number, number, number]> = []
  for (let z = 0; z <= MAP_BUILT_IN_MAX_ZOOM; z++) for (let x = 0; x < 2 ** z; x++) for (let y = 0; y < 2 ** z; y++) tiles.push([z, x, y])
  let done = 0
  let bytes = 0
  await pool(tiles, async ([z, x, y]) => {
    const data = await get(tileUrl(template, z, x, y))
    const kept = data === null || data.length === 0 ? Buffer.alloc(0) : gzipSync(data, { level: 9 })
    bytes += kept.length
    putTile.run(z, x, y, kept, now, now)
    if (++done % 100 === 0) process.stdout.write(`map:world: ${done} / ${tiles.length} tiles\n`)
  })
  const files: Array<{ path: string; url: string; gzip: boolean }> = []
  for (const stack of FONTS) for (const range of BUILT_IN_RANGES) files.push({ path: fontPath(stack, range), url: fontUrl(base, stack, range), gzip: true })
  for (const file of SPRITE_FILES) files.push({ path: `sprites/${file}`, url: `${base}${SPRITE_PATH.replace(/ofm$/, '')}${file}`, gzip: file.endsWith('.json') })
  await pool(files, async ({ path, url, gzip }) => {
    const data = await get(url)
    if (data === null) throw new Error(`${url}: not found`)
    bytes += data.length
    putFile.run(path, gzip ? gzipSync(data, { level: 9 }) : data, gzip ? 1 : 0, now, now)
  })
  const meta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)')
  meta.run('tiles', template)
  meta.run('version', index.version)
  meta.run('attribution', index.attribution)
  meta.run('fetched', new Date(now).toISOString())
  db.close()
  renameSync(partial, served)
  console.log(`map:world: fetched ${tiles.length} tiles and ${files.length} fonts and icons, ${(bytes / 1e6).toFixed(1)} MB gzipped`)
}

/** The world from the fetch: zooms 0 to 4 keep what the style draws there, zoom 5 and the files as served. */
function buildWorld(): void {
  const style = JSON.parse(readFileSync(STYLE, 'utf8')) as { layers: Array<{ 'source-layer'?: string; minzoom?: number; maxzoom?: number; filter?: FilterSpecification }> }
  const drawers = style.layers.flatMap((layer, n) =>
    layer['source-layer'] === undefined
      ? []
      : [{ source: layer['source-layer'], min: layer.minzoom ?? 0, max: layer.maxzoom ?? 24, filter: featureFilter(layer.filter, `layers[${n}].filter`, {}) }],
  )
  const from = new Database(served, { readonly: true })
  const partial = `${target}.partial`
  rmSync(partial, { force: true })
  const db = new Database(partial)
  prepareArchive(db)
  const putTile = db.prepare('INSERT INTO tiles (z, x, y, data, fetched_at, used_at) VALUES (?, ?, ?, ?, ?, ?)')
  db.prepare('ATTACH DATABASE ? AS src').run(served)
  const before: number[] = []
  const after: number[] = []
  db.transaction(() => {
    for (const row of from.prepare('SELECT z, x, y, data, fetched_at, used_at FROM tiles').iterate() as Iterable<{ z: number; x: number; y: number; data: Buffer; fetched_at: number; used_at: number }>) {
      const data = row.z < MAP_BUILT_IN_MAX_ZOOM && row.data.length > 0 ? drawnAt(row.data, row.z, drawers) : row.data
      before[row.z] = (before[row.z] ?? 0) + row.data.length
      after[row.z] = (after[row.z] ?? 0) + data.length
      putTile.run(row.z, row.x, row.y, data, row.fetched_at, row.used_at)
    }
    db.prepare('INSERT INTO files SELECT * FROM src.files').run()
    db.prepare('INSERT INTO meta SELECT * FROM src.meta').run()
  }).call(null)
  for (let z = 0; z <= MAP_BUILT_IN_MAX_ZOOM; z++) console.log(`map:world: zoom ${z}, ${((before[z] ?? 0) / 1e6).toFixed(1)} MB as served, ${((after[z] ?? 0) / 1e6).toFixed(1)} MB kept`)
  from.close()
  db.exec('DETACH DATABASE src')
  db.exec('VACUUM')
  db.close()
  const mb = statSync(partial).size / 1e6
  if (mb > LIMIT_MB) {
    console.error(`map:world: the world is ${mb.toFixed(1)} MB, past the plan's ${LIMIT_MB} MB; left at ${partial} for the numbers. Nothing ships from it.`)
    process.exit(1)
  }
  renameSync(partial, target)
  console.log(`map:world: ${target}, ${mb.toFixed(1)} MB`)
}

interface Drawer { source: string; min: number; max: number; filter: ReturnType<typeof featureFilter> }

/** A tile of zoom `z` with only the features some layer draws between `z` and the next zoom, gzipped. */
function drawnAt(gzipped: Buffer, z: number, drawers: Drawer[]): Buffer {
  const tile = new VectorTile(new PbfReader(gunzipSync(gzipped)))
  const layers: Record<string, { name: string; version: number; extent: number; length: number; feature: (i: number) => VectorTileFeature }> = {}
  for (const [name, layer] of Object.entries(tile.layers)) {
    const drawing = drawers.filter((d) => d.source === name && d.min < z + 1 && d.max > z)
    if (drawing.length === 0) continue
    const kept: VectorTileFeature[] = []
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i)
      const f = { type: feature.type, properties: feature.properties, id: feature.id }
      // A filter that reads the zoom is asked at both ends of the tile's span.
      if (drawing.some((d) => d.filter.filter({ zoom: z }, f as never) || d.filter.filter({ zoom: z + 0.999 }, f as never))) kept.push(feature)
    }
    if (kept.length > 0) layers[name] = { name, version: layer.version, extent: layer.extent, length: kept.length, feature: (i) => present(kept[i]) }
  }
  return Object.keys(layers).length === 0 ? Buffer.alloc(0) : gzipSync(fromVectorTileJs({ layers } as never), { level: 9 })
}

// The Map's two styles (docs/plans/map-section.md, The look): OpenFreeMap's
// "positron" base, its colours replaced by the map palette in tokens.css
// (`--map-*`), light and dark. Every piece is asked of Aleph's main process
// (`aleph-map:`), which answers from the built-in world, then from what it
// keeps, then from the web on a yes: one source, so the built-in world and the
// web's detail meet with no seam. Fails when a label falls under 4.5:1 against
// what it sits on.
//
//   pnpm map:styles   →   src/map/styles/light.json, dark.json (committed)
//
// Run it again when the palette changes; then `pnpm map:world` builds the
// built-in world again, since it keeps only what the style draws.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAP_SCHEME, MAP_WEB_MAX_ZOOM, present } from '@aleph/shared'
import { openFreeMapBase } from '../electron/main/map/openfreemap.js'

const here = dirname(fileURLToPath(import.meta.url))
const OUT = join(here, '..', 'src', 'map', 'styles')
const TOKENS = join(here, '..', 'src', 'styles', 'tokens.css')

type Theme = 'light' | 'dark'
interface Layer { id: string; type: string; source?: string; filter?: unknown; paint?: Record<string, unknown>; layout?: Record<string, unknown> }
interface Style { version: number; name?: string; sources: Record<string, unknown>; sprite: string; glyphs: string; layers: Layer[]; metadata?: Record<string, unknown> }

/** Splits a CSS argument list at its top-level commas. */
function args(text: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth--
    else if (text[i] === ',' && depth === 0) {
      out.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  out.push(text.slice(start).trim())
  return out
}

/** A colour as MapLibre reads it: hex as is, `rgb(r g b / a)` as `rgba(r,g,b,a)`. */
function mapColour(css: string): string {
  if (/^#[0-9a-f]{6}$/i.test(css)) return css.toLowerCase()
  const m = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)$/.exec(css)
  if (m) return `rgba(${String(m[1])},${String(m[2])},${String(m[3])},${String(m[4])})`
  throw new Error(`map:styles: ${css} is neither hex nor rgb(r g b / a)`)
}

/** The palette, by token name without `--map-`, for each theme. */
function palette(): Record<Theme, Record<string, string>> {
  const css = readFileSync(TOKENS, 'utf8')
  const out: Record<Theme, Record<string, string>> = { light: {}, dark: {} }
  for (const m of css.matchAll(/--map-([a-z-]+):\s*light-dark\((.*)\);/g)) {
    const [light, dark] = args(present(m[2]))
    out.light[present(m[1])] = mapColour(present(light))
    out.dark[present(m[1])] = mapColour(present(dark))
  }
  if (Object.keys(out.light).length === 0) throw new Error('map:styles: no --map-* tokens in tokens.css')
  return out
}

/** Which palette colour each base layer takes, by layer id. Unlisted layers keep the base's. */
const PAINT: Record<string, Record<string, string>> = {
  background: { 'background-color': 'land' },
  park: { 'fill-color': 'park' },
  water: { 'fill-color': 'water' },
  landcover_ice_shelf: { 'fill-color': 'land' },
  landcover_glacier: { 'fill-color': 'land' },
  landuse_residential: { 'fill-color': 'land-residential' },
  landcover_wood: { 'fill-color': 'wood' },
  waterway: { 'line-color': 'water' },
  building: { 'fill-color': 'building', 'fill-outline-color': 'building-outline' },
  tunnel_motorway_casing: { 'line-color': 'road-casing' },
  tunnel_motorway_inner: { 'line-color': 'road-motorway-subtle' },
  'aeroway-taxiway': { 'line-color': 'road-minor' },
  'aeroway-runway-casing': { 'line-color': 'road-casing' },
  'aeroway-area': { 'fill-color': 'road-major-subtle' },
  'aeroway-runway': { 'line-color': 'road-major' },
  road_area_pier: { 'fill-color': 'land' },
  road_pier: { 'line-color': 'land' },
  highway_path: { 'line-color': 'road-minor' },
  highway_minor: { 'line-color': 'road-minor' },
  highway_major_casing: { 'line-color': 'road-casing' },
  highway_major_inner: { 'line-color': 'road-major' },
  highway_major_subtle: { 'line-color': 'road-major-subtle' },
  highway_motorway_casing: { 'line-color': 'road-casing' },
  highway_motorway_inner: { 'line-color': 'road-motorway' },
  highway_motorway_subtle: { 'line-color': 'road-motorway-subtle' },
  railway_transit: { 'line-color': 'rail' },
  railway_transit_dashline: { 'line-color': 'land' },
  railway_service: { 'line-color': 'rail' },
  railway_service_dashline: { 'line-color': 'land' },
  railway: { 'line-color': 'rail' },
  railway_dashline: { 'line-color': 'land' },
  highway_motorway_bridge_casing: { 'line-color': 'road-casing' },
  highway_motorway_bridge_inner: { 'line-color': 'road-motorway' },
  boundary_3: { 'line-color': 'border' },
  boundary_2: { 'line-color': 'border' },
  boundary_disputed: { 'line-color': 'border' },
  waterway_line_label: { 'text-color': 'label-water', 'text-halo-color': 'halo' },
  water_name_point_label: { 'text-color': 'label-water', 'text-halo-color': 'halo' },
  water_name_line_label: { 'text-color': 'label-water', 'text-halo-color': 'halo' },
  'highway-name-path': { 'text-color': 'label-road', 'text-halo-color': 'halo' },
  'highway-name-minor': { 'text-color': 'label-road', 'text-halo-color': 'halo' },
  'highway-name-major': { 'text-color': 'label-road', 'text-halo-color': 'halo' },
  airport: { 'text-color': 'label-road', 'text-halo-color': 'halo' },
}
const PLACE_LABEL = { 'text-color': 'label', 'text-halo-color': 'halo' }

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * present(r) + 0.7152 * present(g) + 0.0722 * present(b)
}
function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (present(l1) + 0.05) / (present(l2) + 0.05)
}

const res = await fetch(`${openFreeMapBase()}/styles/positron`, { headers: { 'User-Agent': 'Aleph (map styles)' } })
if (!res.ok) throw new Error(`map:styles: the base style answered ${res.status}`)
const base = (await res.json()) as Style

// The road shields of the United States, and the others' guard: a road with
// no reference has no `ref_length`, which MapLibre warns of and reads as false.
const US_SHIELDS = new Set(['highway-shield-us-interstate', 'road_shield_us'])
base.layers = base.layers.filter((layer) => !US_SHIELDS.has(layer.id))
const guardRefLength = (expr: unknown): unknown =>
  Array.isArray(expr) ? (expr.length === 2 && expr[0] === 'get' && expr[1] === 'ref_length' ? ['coalesce', expr, 99] : expr.map(guardRefLength)) : expr
for (const layer of base.layers) if (layer.filter !== undefined) layer.filter = guardRefLength(layer.filter)

// One source, answered by the main process; the base's shaded relief, which no layer draws, goes.
const used = new Set(base.layers.map((l) => l.source).filter((s): s is string => s !== undefined))
if ([...used].some((s) => s !== 'openmaptiles')) throw new Error(`map:styles: the base draws from ${[...used].join(', ')}; only openmaptiles is answered`)
base.sources = {
  openmaptiles: { type: 'vector', tiles: [`${MAP_SCHEME}://tiles/{z}/{x}/{y}.pbf`], minzoom: 0, maxzoom: MAP_WEB_MAX_ZOOM },
}
base.glyphs = `${MAP_SCHEME}://fonts/{fontstack}/{range}.pbf`
base.sprite = `${MAP_SCHEME}://sprites/ofm`

const colours = palette()
mkdirSync(OUT, { recursive: true })
for (const theme of ['light', 'dark'] as const) {
  const p = colours[theme]
  const style = structuredClone(base)
  style.name = `Aleph ${theme}`
  style.metadata = { 'aleph:theme': theme }
  let touched = 0
  for (const layer of style.layers) {
    const map = PAINT[layer.id] ?? (layer.id.startsWith('label_') ? PLACE_LABEL : null)
    if (map === null) continue
    layer.paint = { ...(layer.paint ?? {}) }
    for (const [prop, key] of Object.entries(map)) {
      const colour = p[key]
      if (colour === undefined) throw new Error(`map:styles: no --map-${key} in tokens.css`)
      layer.paint[prop] = colour
      touched++
    }
    // A firmer halo on the dark map, where a thin one reads as a smudge.
    if (theme === 'dark' && layer.type === 'symbol' && layer.paint['text-halo-color'] !== undefined) layer.paint['text-halo-width'] = 1.4
  }
  const checks: Array<[string, string, string]> = [
    ['label on land', present(p['label']), present(p['land'])],
    ['label on residential', present(p['label']), present(p['land-residential'])],
    ['label on park', present(p['label']), present(p['park'])],
    ['road label on land', present(p['label-road']), present(p['land'])],
    ['water label on water', present(p['label-water']), present(p['water'])],
  ]
  console.log(`${theme}: ${touched} colours; ${checks.map(([n, fg, bg]) => `${n} ${contrast(fg, bg).toFixed(1)}:1`).join(', ')}`)
  const failing = checks.filter(([, fg, bg]) => contrast(fg, bg) < 4.5)
  if (failing.length > 0) throw new Error(`map:styles: ${theme} under 4.5:1: ${failing.map(([n]) => n).join(', ')}`)
  writeFileSync(join(OUT, `${theme}.json`), `${JSON.stringify(style)}\n`)
}
console.log(`map:styles: wrote ${OUT}/light.json and dark.json`)

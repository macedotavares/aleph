import 'maplibre-gl/dist/maplibre-gl.css'
import '../../styles/map.css'
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useRef, useState } from 'react'
import type { MapDetail } from '@aleph/shared'
import { useMapSettings } from '../../hooks/useMapSettings.js'
import { mapStyle, type MapScheme } from '../../lib/map/map-style.js'
import { MOTION } from '../../lib/motion.js'
import { MapAsk } from './MapAsk.js'
import { MapCredit } from './MapCredit.js'

// The Map section (docs/plans/map-section.md), part 1: the ground. MapLibre
// draws the world from pieces the main process answers (`aleph-map:`): the
// world built into the app, what this computer keeps, and the web's detail on a
// yes, asked once by the card. The section fills the window as the Graph
// does, under the sidebar's and the titlebar's glass, and App keeps it
// mounted after its first visit, so returning shows it as it was left.
//
// What it holds is let go while it's hidden (the plan's check, measured
// 2026-11-18: a map that had looked at seven places held about 260 MB in the
// window, hidden, where the Graph of a small workspace held 25 MB). After
// `RELEASE_MS` hidden the map goes, its camera kept; returning makes it again
// where it was left, from the built-in world and the kept pieces, with no
// network, and it fades in as at its first open. A look elsewhere shorter
// than that finds it as it was.

// MapLibre's worker, one self-contained module Vite serves by its URL.
setWorkerUrl(workerUrl)

/** Where the map was left, this window's convenience (as the sidebar's width is). */
const CAMERA_KEY = 'aleph.map.camera'
/** How long the map stays whole once hidden. */
const RELEASE_MS = 15_000

/** The first open's view, until part 2 fits your places: the whole world. */
const WORLD = { center: [10, 28] as [number, number], zoom: 1.4 }

function readCamera(): { center: [number, number]; zoom: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(CAMERA_KEY) ?? 'null') as { lng?: unknown; lat?: unknown; zoom?: unknown } | null
    if (raw !== null && typeof raw.lng === 'number' && typeof raw.lat === 'number' && typeof raw.zoom === 'number') {
      return { center: [raw.lng, raw.lat], zoom: raw.zoom }
    }
  } catch {
    // A camera that can't be read opens on the world.
  }
  return WORLD
}

function saveCamera(map: MapLibreMap): void {
  const { lng, lat } = map.getCenter()
  try {
    localStorage.setItem(CAMERA_KEY, JSON.stringify({ lng, lat, zoom: map.getZoom() }))
  } catch {
    // The next open starts on the world.
  }
}

/** The palette the window draws: its chosen theme, or the system's. */
function windowScheme(): MapScheme {
  const chosen = document.documentElement.getAttribute('data-theme')
  if (chosen === 'light' || chosen === 'dark') return chosen
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Labels cross-fade as pieces arrive, at `base`; under reduced motion at `quick` (motion rule 7). */
function labelFadeMs(): number {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (reduced ? MOTION.quick : MOTION.base) * 1000
}

type ProbeHost = HTMLDivElement & { __map?: MapLibreMap }

export default function MapSection({ shown }: { shown: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [settings, setSettings] = useMapSettings()
  const detail: MapDetail | null = settings?.detail ?? null
  const detailRef = useRef<MapDetail>('unasked')
  if (detail !== null) detailRef.current = detail
  const [loading, setLoading] = useState(true)
  // Whole while shown, and for RELEASE_MS after.
  const [alive, setAlive] = useState(shown)
  useEffect(() => {
    if (shown) {
      setAlive(true)
      return
    }
    const timer = window.setTimeout(() => setAlive(false), RELEASE_MS)
    return () => window.clearTimeout(timer)
  }, [shown])

  // The map, made once the switch is read, so its first pieces come from the right places.
  const known = detail !== null
  useEffect(() => {
    const el = container.current as ProbeHost | null
    if (!known || !alive || el === null) return
    setLoading(true)
    const camera = readCamera()
    const map = new MapLibreMap({
      container: el,
      style: mapStyle(windowScheme(), detailRef.current, navigator.language),
      center: camera.center,
      zoom: camera.zoom,
      minZoom: 0,
      maxZoom: 18,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: labelFadeMs(),
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.on('moveend', () => saveCamera(map))
    map.once('load', () => setLoading(false))
    mapRef.current = map
    // For the specs, as the Graph's scene is (`__graph`).
    el.__map = map
    // A theme switch is one cross-fade of the whole window, pictured before
    // and after: the map takes its new colours and draws them before the
    // after picture, so it fades with the rest.
    const retheme = () => {
      if (!map.isStyleLoaded()) return
      map.setStyle(mapStyle(windowScheme(), detailRef.current, navigator.language), { diff: true })
      map.redraw()
    }
    const observer = new MutationObserver(retheme)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', retheme)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', retheme)
      delete el.__map
      saveCamera(map)
      map.remove()
      mapRef.current = null
    }
  }, [known, alive])

  // The yes or the no: the source reaches the web's zooms, or stops at the built-in world's.
  useEffect(() => {
    const map = mapRef.current
    if (map === null || detail === null) return
    const apply = () => map.setStyle(mapStyle(windowScheme(), detail, navigator.language), { diff: true })
    if (map.isStyleLoaded()) apply()
    else map.once('load', apply)
  }, [detail])

  // Back in view while still whole: the window may have changed size meanwhile.
  useEffect(() => {
    if (shown) mapRef.current?.resize()
  }, [shown])

  return (
    <div className={`map-view${loading ? ' map-view--loading' : ''}`} aria-label="Map">
      <div ref={container} className="map-canvas" />
      {detail === 'unasked' && !loading && <MapAsk onAnswer={(next) => void setSettings({ detail: next })} />}
      <MapCredit />
    </div>
  )
}

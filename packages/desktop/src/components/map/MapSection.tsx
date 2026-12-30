import 'maplibre-gl/dist/maplibre-gl.css'
import '../../styles/map.css'
import { LngLatBounds, Map as MapLibreMap, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MapDetail, MapPin, WorldPlace, WorldGrain } from '@aleph/shared'
import { useNavigationContext } from '../../contexts/NavigationContext.js'
import { useSidePane } from '../../contexts/SidePaneContext.js'
import { useMapPins } from '../../hooks/useMapPins.js'
import { useMapSettings } from '../../hooks/useMapSettings.js'
import { chromeInsets, keepChromePadding } from '../../lib/map/chrome-insets.js'
import { mapStyle, type MapScheme } from '../../lib/map/map-style.js'
import { reachCircle } from '../../lib/map/reach.js'
import { MOTION } from '../../lib/motion.js'
import { openSettingsAt } from '../../lib/open-settings.js'
import { addWorldPlace, mapOffline, onMapOffline } from '../../lib/ipc.js'
import { errorWords } from '../../lib/error-words.js'
import { showToast } from '../../lib/toast.js'
import { historyStore } from '../../services/history/index.js'
import { MapAsk } from './MapAsk.js'
import { MapCredit } from './MapCredit.js'
import { MapMirror } from './MapMirror.js'
import { MapPins } from './MapPins.js'
import { PlacesHere } from './PlacesHere.js'
import { MapSearch, type Picked } from './MapSearch.js'
import { WorldMark } from './WorldMark.js'
import { Button } from '../buttons/Button.js'
import { present } from '@aleph/shared'

// The Map section (docs/plans/map-section.md). MapLibre draws the world from
// pieces the main process answers (`aleph-map:`): the world built into the
// app, what this computer keeps, and the web's detail on a yes, asked once
// by the card. Every place is a pin with its notes' count, a dot with none
// (part 2). A click selects a pin, shows the place's reach and opens its page
// in the side pane's Map tab, whose page the next pin replaces (side-pane-tabs),
// the map staying where it is; a double click opens the
// page in the main view. The section fills the window as the Graph does,
// under the sidebar's and the titlebar's glass, and App keeps it mounted
// after its first visit, so returning shows it as it was left.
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

/** A picked place's flight: over `--motion-mark`, 600 ms; a jump under reduced motion. */
const MARK_MS = 600
/** How near the camera comes to a place of the world, by its grain. */
const WORLD_ZOOM: Record<WorldGrain, number> = { country: 5, city: 11, neighbourhood: 14, street: 16, other: 16 }

/** The view with no places and no camera kept: the whole world. */
const WORLD = { center: [10, 28] as [number, number], zoom: 1.4 }

/** The selected place's reach: a source and its two layers, carried through every change of style. */
const REACH = 'aleph-reach'
const OWN = 'aleph-'

function readCamera(): { center: [number, number]; zoom: number } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(CAMERA_KEY) ?? 'null') as { lng?: unknown; lat?: unknown; zoom?: unknown } | null
    if (raw !== null && typeof raw.lng === 'number' && typeof raw.lat === 'number' && typeof raw.zoom === 'number') {
      return { center: [raw.lng, raw.lat], zoom: raw.zoom }
    }
  } catch {
    // why: a camera that can't be read opens as a first open does.
  }
  return null
}

function saveCamera(map: MapLibreMap): void {
  const { lng, lat } = map.getCenter()
  try {
    localStorage.setItem(CAMERA_KEY, JSON.stringify({ lng, lat, zoom: map.getZoom() }))
  } catch {
    // why: the next open starts as a first open does.
  }
}

/** The palette the window draws: its chosen theme, or the system's. */
function windowScheme(): MapScheme {
  const chosen = document.documentElement.getAttribute('data-theme')
  if (chosen === 'light' || chosen === 'dark') return chosen
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Labels cross-fade as pieces arrive, at `base`; under reduced motion at `quick` (motion rule 7). */
function labelFadeMs(): number {
  return (reduced() ? MOTION.quick : MOTION.base) * 1000
}

/** A token's colour as MapLibre reads it: resolved by the page, then read back from a pixel. */
function tokenColour(token: string): string {
  const probe = document.createElement('span')
  probe.style.color = `var(${token})`
  probe.style.display = 'none'
  document.body.appendChild(probe)
  const css = getComputedStyle(probe).color
  probe.remove()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const g = present(canvas.getContext('2d'))
  g.fillStyle = css
  g.fillRect(0, 0, 1, 1)
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data
  return `rgb(${String(r)}, ${String(gr)}, ${String(b)})`
}

/**
 * A new style for the map, the page's own layers (the reach) carried over:
 * a change of theme or of the web's detail swaps the base, never them.
 */
function restyle(map: MapLibreMap, next: StyleSpecification): void {
  map.setStyle(next, {
    diff: true,
    transformStyle: (previous, style) => {
      if (previous === undefined) return style
      const sources = Object.fromEntries(Object.entries(previous.sources).filter(([id]) => id.startsWith(OWN)))
      return { ...style, sources: { ...style.sources, ...sources }, layers: [...style.layers, ...previous.layers.filter((l) => l.id.startsWith(OWN))] }
    },
  })
}

/** The reach's layers, in the accent, under the pins (markers sit above every layer). */
function ensureReach(map: MapLibreMap): void {
  if (map.getSource(REACH) === undefined) map.addSource(REACH, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  const accent = tokenColour('--accent')
  if (map.getLayer(`${REACH}-fill`) === undefined) map.addLayer({ id: `${REACH}-fill`, type: 'fill', source: REACH, paint: { 'fill-color': accent, 'fill-opacity': 0.12 } })
  else map.setPaintProperty(`${REACH}-fill`, 'fill-color', accent)
  if (map.getLayer(`${REACH}-line`) === undefined) map.addLayer({ id: `${REACH}-line`, type: 'line', source: REACH, paint: { 'line-color': accent, 'line-width': 1.5, 'line-opacity': 0.7 } })
  else map.setPaintProperty(`${REACH}-line`, 'line-color', accent)
}

/** The first open: every place on screen, clear of the panels (the map's padding) and the band. */
function fitPlaces(map: MapLibreMap, pins: readonly MapPin[]): void {
  if (pins.length === 0) return
  const bounds = new LngLatBounds()
  for (const p of pins) bounds.extend([p.lon, p.lat])
  map.fitBounds(bounds, { padding: { left: 48, right: 48, top: chromeInsets().top, bottom: 48 }, maxZoom: 13, duration: 0 })
}

type ProbeHost = HTMLDivElement & { __map?: MapLibreMap }

export default function MapSection({ shown }: { shown: boolean }) {
  const container = useRef<ProbeHost>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [settings, setSettings] = useMapSettings()
  const detail: MapDetail | null = settings?.detail ?? null
  const detailRef = useRef<MapDetail>('unasked')
  if (detail !== null) detailRef.current = detail
  const [loading, setLoading] = useState(true)
  const pins = useMapPins()
  const [selected, setSelected] = useState<string | null>(null)
  // Places that share one point, listed by a click on their group (part 3).
  const [listed, setListed] = useState<{ members: readonly MapPin[]; x: number; y: number } | null>(null)
  // A place of the world the search picked, marked until it's added, let go, or another place is picked (part 4).
  const [marked, setMarked] = useState<WorldPlace | null>(null)
  const [adding, setAdding] = useState(false)
  // The web out of reach while the map draws from it (part 5).
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    let live = true
    void mapOffline().then((now) => { if (live) setOffline(now) })
    const off = onMapOffline(setOffline)
    return () => {
      live = false
      off()
    }
  }, [])
  const { openFromMap, tabs } = useSidePane()
  const { jumpToBlock } = useNavigationContext()
  // Whole while shown, and for RELEASE_MS after.
  const [alive, setAlive] = useState(shown)
  useEffect(() => {
    if (shown) {
      setAlive(true)
      return
    }
    const timer = window.setTimeout(() => { setAlive(false) }, RELEASE_MS)
    return () => { window.clearTimeout(timer) }
  }, [shown])

  // The map, made once the switch is read, so its first pieces come from the right places.
  const known = detail !== null
  useEffect(() => {
    const el = container.current
    if (!known || !alive || el === null) return
    setLoading(true)
    const camera = readCamera() ?? WORLD
    const instance = new MapLibreMap({
      container: el,
      style: mapStyle(windowScheme(), detailRef.current, navigator.language),
      center: camera.center,
      zoom: camera.zoom,
      minZoom: 0,
      maxZoom: 18,
      // One world, never its copies: zoomed out, the map stops where the world
      // fills the window's width, centred on it, as a familiar world map
      // (your note, 2026-11-18: Brazil, Africa and Europe drew twice).
      renderWorldCopies: false,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: labelFadeMs(),
    })
    instance.touchZoomRotate.disableRotation()
    instance.keyboard.disableRotation()
    // The chrome is the map's padding, kept as it moves (`keepChromePadding`).
    const chrome = keepChromePadding(instance)
    chromeRef.current = chrome
    instance.on('moveend', () => { saveCamera(instance) })
    instance.once('load', () => {
      ensureReach(instance)
      setLoading(false)
    })
    // A click on the map, off every pin, lets the selected one go, and the world's mark, and a list close.
    instance.on('click', () => {
      setSelected(null)
      setMarked(null)
      setListed(null)
    })
    instance.on('movestart', () => { setListed(null) })
    setMap(instance)
    // For the specs, as the Graph's scene is (`__graph`).
    el.__map = instance
    // A theme switch is one cross-fade of the whole window, pictured before
    // and after: the map takes its new colours and draws them before the
    // after picture, so it fades with the rest.
    const retheme = () => {
      if (!instance.isStyleLoaded()) return
      restyle(instance, mapStyle(windowScheme(), detailRef.current, navigator.language))
      ensureReach(instance)
      instance.redraw()
    }
    const observer = new MutationObserver(retheme)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', retheme)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', retheme)
      chrome.stop()
      chromeRef.current = null
      delete el.__map
      saveCamera(instance)
      instance.remove()
      setMap(null)
    }
  }, [known, alive])

  // The yes or the no: the source reaches the web's zooms, or stops at the built-in world's.
  useEffect(() => {
    if (map === null || detail === null) return
    const apply = () => { restyle(map, mapStyle(windowScheme(), detail, navigator.language)) }
    if (map.isStyleLoaded()) apply()
    else map.once('load', apply)
  }, [map, detail])

  // The side pane opening or closing moves the chrome, which nothing the padding watches says.
  const chromeRef = useRef<ReturnType<typeof keepChromePadding> | null>(null)
  const paneOpen = tabs.length > 0
  useEffect(() => {
    chromeRef.current?.follow()
  }, [paneOpen])

  // The first open with no camera kept fits every place; after it, the map opens where it was left.
  const fitted = useRef(false)
  useEffect(() => {
    if (map === null || pins === null || fitted.current) return
    fitted.current = true
    if (readCamera() === null && pins.length > 0) fitPlaces(map, pins)
  }, [map, pins])

  // The selected place's reach grows from its pin at `base`; at once under reduced motion.
  const place = pins?.find((p) => p.id === selected) ?? null
  const reach = place === null ? null : { lat: place.lat, lon: place.lon, radius: place.radius }
  useEffect(() => {
    if (map === null || loading) return
    const source = () => map.getSource<GeoJSONSource>(REACH)
    if (reach === null) {
      void source()?.setData({ type: 'FeatureCollection', features: [] })
      return
    }
    const ms = reduced() ? 0 : MOTION.base * 1000
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = ms === 0 ? 1 : Math.min(1, (now - start) / ms)
      const eased = 1 - (1 - t) ** 3
      void source()?.setData(reachCircle(reach.lat, reach.lon, reach.radius * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(frame) }
    // A pin's own count changing keeps its circle where it is.
  }, [map, loading, reach?.lat, reach?.lon, reach?.radius]) // eslint-disable-line react-hooks/exhaustive-deps -- a pin's own count changing keeps its circle where it is

  // A place gone (trashed, no place now) is no longer selected; one just
  // added is selected before its pin arrives, and kept till it does.
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (selected === null || pins === null) return
    if (pins.some((p) => p.id === selected)) seen.current = selected
    else if (seen.current === selected) setSelected(null)
  }, [pins, selected])

  // Back in view while still whole: the window may have changed size meanwhile.
  useEffect(() => {
    if (shown) map?.resize()
  }, [shown, map])

  const select = useCallback(
    (id: string) => {
      setMarked(null)
      setSelected(id)
      void openFromMap(id)
    },
    [openFromMap],
  )
  const open = useCallback((id: string) => void jumpToBlock(id, 'map-pin'), [jumpToBlock])

  // The search's centre: the map's, for the world's places near it first.
  const near = useCallback(() => {
    if (map === null) return null
    const { lat, lng } = map.getCenter()
    return { lat, lon: lng }
  }, [map])

  /** The camera to a picked place, clear of the chrome, over `mark`. */
  const flyTo = useCallback(
    (lat: number, lon: number, zoom: number) => {
      if (map === null) return
      map.flyTo({ center: [lon, lat], zoom, duration: reduced() ? 0 : MARK_MS, essential: true })
    },
    [map],
  )

  const picked = useCallback(
    (pick: Picked) => {
      if (map === null) return
      if (pick.kind === 'yours') {
        flyTo(pick.pin.lat, pick.pin.lon, Math.max(map.getZoom(), 13))
        select(pick.pin.id)
        return
      }
      setMarked(pick.place)
      flyTo(pick.place.lat, pick.place.lon, WORLD_ZOOM[pick.place.grain])
    },
    [map, flyTo, select],
  )

  // Added: made as Places makes one, one undo step taking away what it made.
  const add = useCallback(async () => {
    if (marked === null) return
    setAdding(true)
    try {
      const added = await addWorldPlace(marked)
      if (added.made.length > 0) {
        const label = `Add ${marked.name} to my places`
        historyStore.record(
          label,
          [
            {
              kind: 'connectionStep',
              step: {
                app: null,
                label,
                undo: [...added.made].reverse().map((id) => ({ op: 'take-away' as const, id })),
                redo: added.made.map((id) => ({ op: 'bring-back' as const, id })),
              },
            },
          ],
          null,
        )
      }
      select(added.id)
    } catch (err) {
      // why: the toast below tells the person.
      showToast(errorWords(err, 'The place couldn’t be added.'))
    } finally {
      setAdding(false)
    }
  }, [marked, select])

  return (
    <div className={`map-view${loading ? ' map-view--loading' : ''}`} aria-label="Map">
      <div ref={container} className="map-canvas" />
      {map !== null && !loading && pins !== null && (
        <MapPins map={map} pins={pins} selected={selected} onSelect={select} onOpen={open} onList={(members, at) => { setListed({ members, ...at }) }} />
      )}
      {listed !== null && (
        <PlacesHere
          members={listed.members}
          x={listed.x}
          y={listed.y}
          onPick={(id) => {
            setListed(null)
            select(id)
          }}
          onClose={() => { setListed(null) }}
        />
      )}
      {map !== null && !loading && marked !== null && <WorldMark map={map} place={marked} shown={shown} adding={adding} onAdd={() => void add()} onClose={() => { setMarked(null) }} />}
      {map !== null && !loading && pins !== null && settings !== null && (
        <MapSearch shown={shown} pins={pins} world={settings.world} near={near} onAnswerWorld={(world) => void setSettings({ world })} onPick={picked} onClear={() => { setMarked(null) }} />
      )}
      {detail === 'unasked' && !loading && <MapAsk onAnswer={(next) => void setSettings({ detail: next })} />}
      {detail !== null && detail !== 'unasked' && !loading && pins !== null && pins.length === 0 && (
        <div className="map-ask map-empty overlay-surface" role="note" style={{ ['--pop-dy' as string]: '2px', transformOrigin: 'bottom center' }}>
          <h2 className="map-ask-title">No places yet</h2>
          <p className="map-ask-text">Turn on Places to record where your notes are made. Each place they’re made in shows here, with its notes.</p>
          <div className="map-ask-actions">
            <Button onClick={() => { openSettingsAt('places', '') }}>
              Open Settings › Places
            </Button>
          </div>
        </div>
      )}
      <MapCredit offline={offline && detail === 'web'} />
      <MapMirror map={map} loading={loading} />
    </div>
  )
}

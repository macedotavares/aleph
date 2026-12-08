import { LngLatBounds, Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MapPin } from '@aleph/shared'
import { FOOTPRINT, PinLevels, TOP_ZOOM, ZOOM_STEP, byRank, levelFor, warmLevels, withoutPlace, type PinGroup } from '../../lib/map/clusters.js'
import { chromeInsets } from '../../lib/map/chrome-insets.js'
import { markerRoom } from '../../lib/map/pin-room.js'
import { usePinRoom } from '../../hooks/usePinRoom.js'
import { useMarkerMotion, type ShownMarker } from './markerMotion.js'
import { present } from '@aleph/shared'

// The Map's pins (docs/plans/map-section.md, parts 2 and 3): a place holding
// notes draws a pin with their count, one holding none a small dot; pins
// that would touch at the zoom join into a group showing the sum of their
// counts (`lib/map/clusters.ts`), splitting and joining with motion as the
// zoom crosses a level (`markerMotion.ts`). A click on a pin selects it, a
// double click opens its page; a click on a group moves the map in to where
// it splits, over `travel`, or lists the places that share one point. The
// selected place keeps a pin of its own. Each is a MapLibre marker whose
// element React draws into, so a pin takes the app's type and tokens; only
// those near the view are drawn, which keeps the page small. A name the map
// writes where a marker stands hides while the marker covers it, and shows
// once it has room (`usePinRoom`).

/** The words a marker stands for, for assistive tech. */
function words(group: PinGroup): string {
  const n = group.notes
  const notes = n === 0 ? 'no notes' : `${n.toLocaleString()} ${n === 1 ? 'note' : 'notes'}`
  if (group.members.length === 1) return `${present(group.members[0]).name}, ${notes}`
  return `${group.members.length} places, ${notes}`
}

/** A group's tooltip: its first places by name, the most notes first. */
function title(group: PinGroup): string {
  if (group.members.length === 1) return present(group.members[0]).name
  const names = [...group.members].sort(byRank).slice(0, 3).map((m) => m.name)
  const more = group.members.length - names.length
  return more > 0 ? `${names.join(', ')} and ${more} more` : names.join(', ')
}

/** Whether `inner` lies inside `outer` grown by `margin` of its size on each side. */
function within(inner: LngLatBounds, outer: LngLatBounds, margin: number): boolean {
  const dx = (outer.getEast() - outer.getWest()) * margin
  const dy = (outer.getNorth() - outer.getSouth()) * margin
  return (
    inner.getWest() >= outer.getWest() - dx &&
    inner.getEast() <= outer.getEast() + dx &&
    inner.getSouth() >= outer.getSouth() - dy &&
    inner.getNorth() <= outer.getNorth() + dy
  )
}

/** The camera eases over `--motion-travel`, 400 ms, and jumps under reduced motion. */
const TRAVEL_MS = 400
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function MapPins({
  map,
  pins,
  selected,
  onSelect,
  onOpen,
  onList,
}: {
  map: MapLibreMap
  pins: readonly MapPin[]
  selected: string | null
  onSelect: (id: string) => void
  onOpen: (id: string) => void
  /** Places that share one point, a click on their group listing them, by where it stands on screen. */
  onList: (members: readonly MapPin[], at: { x: number; y: number }) => void
}) {
  const [view, setView] = useState<{ level: number; bounds: LngLatBounds } | null>(null)
  const levels = useMemo(() => new PinLevels(pins), [pins])
  // The levels the markers come from: the pins' own once their level is built.
  const [ready, setReady] = useState<PinLevels | null>(null)

  // Regroups as soon as the zoom crosses a level, mid-pinch included. The
  // markers kept are those within half the view around it, and the view
  // they were kept for moves on as soon as the map passes a quarter of its
  // size past it, mid-pan or mid-pinch, so a marker exists, faded in, before
  // it scrolls in (your note, 2026-11-18: they popped in once the map stopped).
  useEffect(() => {
    let level: number | null = null
    let kept: LngLatBounds | null = null
    const keep = (at: number) => {
      kept = map.getBounds()
      setView({ level: at, bounds: kept })
    }
    const onMove = () => {
      const next = levelFor(map.getZoom(), level)
      if (next !== level) {
        level = next
        keep(next)
        return
      }
      if (kept === null || !within(map.getBounds(), kept, 0.25)) keep(next)
    }
    const onMoveEnd = () => {
      level = levelFor(map.getZoom(), level)
      keep(level)
    }
    onMoveEnd()
    map.on('move', onMove)
    map.on('moveend', onMoveEnd)
    return () => {
      map.off('move', onMove)
      map.off('moveend', onMoveEnd)
    }
  }, [map])

  // Levels are built in short slices, the one on screen first.
  const level = view?.level
  useEffect(
    () =>
      warmLevels(levels, () => {
        if (level !== undefined && levels.has(level)) setReady(levels)
      }),
    [levels, level],
  )
  // Until the new pins' level is built (a count changed), the markers stay as they were.
  const source = ready

  const selectedPin = selected === null ? undefined : pins.find((p) => p.id === selected)
  const shown = useMemo((): Array<ShownMarker & { group: PinGroup }> => {
    if (view === null || source === null) return []
    const groups = source.get(view.level).flatMap((g) => (selected === null ? [g] : (withoutPlace(g, selected) ?? [])))
    const { bounds } = view
    // Half the view around it, so markers exist before they scroll in.
    const west = bounds.getWest()
    const east = bounds.getEast()
    const south = bounds.getSouth()
    const north = bounds.getNorth()
    const dx = (east - west) * 0.5
    const dy = (north - south) * 0.5
    const near = ({ lng, lat }: { lng: number; lat: number }) => lng >= west - dx && lng <= east + dx && lat >= south - dy && lat <= north + dy
    const markers = groups.filter(near).map((group) => {
      const lead = present(group.members[0])
      const single = group.members.length === 1
      // A group keyed by its lead, so one that gains or loses places stays mounted and glides to its new centre.
      return { key: single ? lead.id : `group:${lead.id}`, lng: group.lng, lat: group.lat, members: group.members, zIndex: single ? 0 : 1, group }
    })
    if (selectedPin !== undefined) {
      markers.push({
        key: selectedPin.id,
        lng: selectedPin.lon,
        lat: selectedPin.lat,
        members: [selectedPin],
        zIndex: 2,
        group: { members: [selectedPin], lng: selectedPin.lon, lat: selectedPin.lat, notes: selectedPin.notes },
      })
    }
    return markers
  }, [view, source, selected, selectedPin])

  const motion = useMarkerMotion(map, shown)

  // Each marker's room, which the map's own labels leave to it.
  const room = useMemo(
    () =>
      shown.map(({ lng, lat, group }) => {
        const single = group.members.length === 1
        return { lng, lat, ...markerRoom(group.notes, !single, single && present(group.members[0]).id === selected) }
      }),
    [shown, selected],
  )
  usePinRoom(map, room)

  // A group fits its places on screen and zooms in at least to where it splits,
  // so one click always opens it; places sharing one point list instead.
  const expand = (group: PinGroup) => {
    const split = source !== null && level !== undefined ? source.splitZoom(level, present(group.members[0]).id) : null
    if (split === null) {
      const { x, y } = map.project([group.lng, group.lat])
      onList(group.members, { x, y })
      return
    }
    const lngs = group.members.map((m) => m.lon)
    const lats = group.members.map((m) => m.lat)
    const side = FOOTPRINT.min + FOOTPRINT.gap * 4
    const fit = map.cameraForBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      // Clear of the panels too, the map's padding, which a fit adds; and of the band.
      { padding: { top: chromeInsets().top + FOOTPRINT.height, bottom: FOOTPRINT.height * 2, left: side, right: side }, maxZoom: TOP_ZOOM },
    )
    // Half a level past the split, so the regrouping's margin doesn't hold the group whole.
    const zoom = Math.max(fit?.zoom ?? 0, Math.min(TOP_ZOOM, split + ZOOM_STEP / 2))
    map.easeTo({ center: fit?.center ?? [group.lng, group.lat], zoom, duration: reduced() ? 0 : TRAVEL_MS, essential: true })
  }

  return (
    <>
      {shown.map(({ key, lng, lat, zIndex, group }) => (
        <PinMarker
          key={key}
          map={map}
          lng={lng}
          lat={lat}
          zIndex={zIndex}
          inner={motion(key)}
          group={group}
          selected={group.members.length === 1 && present(group.members[0]).id === selected}
          onPress={() => { if (group.members.length === 1) onSelect(present(group.members[0]).id); else expand(group) }}
          onOpen={() => {
            if (group.members.length === 1) onOpen(present(group.members[0]).id)
          }}
        />
      ))}
    </>
  )
}

function PinMarker({
  map,
  lng,
  lat,
  zIndex,
  inner,
  group,
  selected,
  onPress,
  onOpen,
}: {
  map: MapLibreMap
  lng: number
  lat: number
  zIndex: number
  inner: (el: HTMLElement | null) => void
  group: PinGroup
  selected: boolean
  onPress: () => void
  onOpen: () => void
}) {
  const [marker] = useState(() => new Marker({ element: document.createElement('div'), anchor: 'center' }))
  const handlers = useRef({ onPress, onOpen })
  handlers.current = { onPress, onOpen }

  useLayoutEffect(() => {
    marker.setLngLat([lng, lat])
  }, [marker, lng, lat])

  useLayoutEffect(() => {
    marker.addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, marker])

  useLayoutEffect(() => {
    marker.getElement().style.zIndex = String(zIndex)
  }, [marker, zIndex])

  // Caught on the marker's own element, before the map's handlers on the
  // canvas's container hear them: a press on a pin pans nothing, and its
  // double click zooms nothing.
  useEffect(() => {
    const el = marker.getElement()
    const stop = (e: Event) => { e.stopPropagation() }
    const click = (e: MouseEvent) => {
      e.stopPropagation()
      handlers.current.onPress()
    }
    const double = (e: MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
      handlers.current.onOpen()
    }
    el.addEventListener('mousedown', stop)
    el.addEventListener('pointerdown', stop)
    el.addEventListener('touchstart', stop)
    el.addEventListener('click', click)
    el.addEventListener('dblclick', double)
    return () => {
      el.removeEventListener('mousedown', stop)
      el.removeEventListener('pointerdown', stop)
      el.removeEventListener('touchstart', stop)
      el.removeEventListener('click', click)
      el.removeEventListener('dblclick', double)
    }
  }, [marker])

  const single = group.members.length === 1
  const place = single ? present(group.members[0]) : null
  return createPortal(
    <div ref={inner} className="map-marker">
      <button
        type="button"
        className={`${group.notes > 0 ? 'map-pin' : 'map-dot'}${single ? '' : ' map-group'}`}
        data-selected={selected ? 'true' : 'false'}
        data-place={place?.id}
        data-group={single ? undefined : present(group.members[0]).id}
        title={title(group)}
        aria-label={words(group)}
        aria-pressed={single ? selected : undefined}
      >
        {group.notes > 0 ? group.notes.toLocaleString() : null}
      </button>
    </div>,
    marker.getElement(),
  )
}

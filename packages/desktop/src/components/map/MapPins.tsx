import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MapPin } from '@aleph/shared'

// The Map's pins (docs/plans/map-section.md, part 2): a place holding notes
// draws a pin with their count, one holding none a small dot. A click selects
// it, a double click opens its page. Each is a MapLibre marker whose element
// React draws into, so a pin takes the app's type and tokens; a marker moves
// in place as its place does. Grouping by zoom is part 3's.

/** The words a pin's number stands for, for assistive tech. */
function notesWords(pin: MapPin): string {
  return pin.notes === 0 ? `${pin.name}, no notes` : `${pin.name}, ${pin.notes.toLocaleString()} ${pin.notes === 1 ? 'note' : 'notes'}`
}

export function MapPins({
  map,
  pins,
  selected,
  onSelect,
  onOpen,
}: {
  map: MapLibreMap
  pins: readonly MapPin[]
  selected: string | null
  onSelect: (id: string) => void
  onOpen: (id: string) => void
}) {
  return (
    <>
      {pins.map((pin) => (
        <PinMarker key={pin.id} map={map} pin={pin} selected={pin.id === selected} onSelect={onSelect} onOpen={onOpen} />
      ))}
    </>
  )
}

function PinMarker({
  map,
  pin,
  selected,
  onSelect,
  onOpen,
}: {
  map: MapLibreMap
  pin: MapPin
  selected: boolean
  onSelect: (id: string) => void
  onOpen: (id: string) => void
}) {
  const [marker] = useState(() => new Marker({ element: document.createElement('div'), anchor: 'center' }))
  const handlers = useRef({ onSelect, onOpen, id: pin.id })
  handlers.current = { onSelect, onOpen, id: pin.id }

  useLayoutEffect(() => {
    marker.setLngLat([pin.lon, pin.lat])
  }, [marker, pin.lon, pin.lat])

  useLayoutEffect(() => {
    marker.addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, marker])

  // The selected pin above the others.
  useLayoutEffect(() => {
    marker.getElement().style.zIndex = selected ? '2' : ''
  }, [marker, selected])

  // Caught on the marker's own element, before the map's handlers on the
  // canvas's container hear them: a press on a pin pans nothing, and its
  // double click zooms nothing.
  useEffect(() => {
    const el = marker.getElement()
    const stop = (e: Event) => e.stopPropagation()
    const click = (e: MouseEvent) => {
      e.stopPropagation()
      handlers.current.onSelect(handlers.current.id)
    }
    const double = (e: MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
      handlers.current.onOpen(handlers.current.id)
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

  return createPortal(
    <button
      type="button"
      className={pin.notes > 0 ? 'map-pin' : 'map-dot'}
      data-selected={selected ? 'true' : 'false'}
      data-place={pin.id}
      title={pin.name}
      aria-label={notesWords(pin)}
      aria-pressed={selected}
    >
      {pin.notes > 0 ? pin.notes.toLocaleString() : null}
    </button>,
    marker.getElement(),
  )
}

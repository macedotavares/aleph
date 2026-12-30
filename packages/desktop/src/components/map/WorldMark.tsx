import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { WorldPlace } from '@aleph/shared'
import { Button } from '../buttons/Button.js'
import { Icon } from '../Icon.js'
import { leaveAsCopy } from '../../lib/overlay-motion.js'
import { useEscapeLayer } from '../../hooks/useEscapeLayer.js'

/**
 * A place of the world the search picked (docs/plans/map-section.md, part
 * 4), marked where it is with its name and Add to my places. The card is an
 * overlay above the mark: it arrives at `base`, as an overlay pops, and
 * leaves at `quick` where it stood. Presses on it stay off the map. Its ×
 * and Escape let it go, as a click on the map does (#2296), Escape only
 * while the map is the section shown.
 */
export function WorldMark({
  map,
  place,
  shown,
  adding,
  onAdd,
  onClose,
}: {
  map: MapLibreMap
  place: WorldPlace
  shown: boolean
  adding: boolean
  onAdd: () => void
  onClose: () => void
}) {
  const [marker] = useState(() => new Marker({ element: document.createElement('div'), anchor: 'bottom' }))
  const card = useRef<HTMLDivElement>(null)
  useEscapeLayer(onClose, shown)
  // Declared before the marker's effect, so its cleanup copies the card
  // while the marker still holds it in place.
  useLayoutEffect(() => {
    const el = card.current
    return () => {
      if (el !== null) leaveAsCopy(el)
    }
  }, [])
  useLayoutEffect(() => {
    marker.setLngLat([place.lon, place.lat])
  }, [marker, place.lon, place.lat])
  useLayoutEffect(() => {
    marker.getElement().style.zIndex = '3'
    marker.addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, marker])
  useEffect(() => {
    const el = marker.getElement()
    const stop = (e: Event) => { e.stopPropagation() }
    for (const type of ['mousedown', 'pointerdown', 'touchstart', 'click', 'dblclick', 'wheel']) el.addEventListener(type, stop)
    return () => {
      for (const type of ['mousedown', 'pointerdown', 'touchstart', 'click', 'dblclick', 'wheel']) el.removeEventListener(type, stop)
    }
  }, [marker])
  return createPortal(
    <div className="map-world-mark">
      <div ref={card} className="map-world-card overlay-surface" role="group" aria-label={place.name} style={{ ['--pop-dy' as string]: '2px', transformOrigin: 'bottom center' }}>
        <div className="map-world-name">{place.name}</div>
        <div className="map-world-meta">{place.where === '' ? place.kind : `${place.kind} · ${place.where}`}</div>
        <Button variant="ghost" size="small" iconOnly round className="map-world-close" aria-label="Close" title="Close" onClick={onClose}>
          <Icon name="dismiss" size={16} />
        </Button>
        <Button variant="primary" disabled={adding} onClick={onAdd}>
          {adding ? 'Adding…' : 'Add to my places'}
        </Button>
      </div>
      <div className="map-world-point" aria-hidden="true" />
    </div>,
    marker.getElement(),
  )
}

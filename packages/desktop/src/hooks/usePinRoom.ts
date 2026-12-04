import type { GeoJSONSource, Map as MapLibreMap, MapStyleImageMissingEvent } from 'maplibre-gl'
import { useEffect, useMemo, useRef } from 'react'
import { roomFeatures, roomImageSize, type RoomMarker } from '../lib/map/pin-room.js'

// The pins' room on the map's own labels (`lib/map/pin-room.ts`): a source of
// the markers' boxes and a symbol layer drawing their empty images above every
// label, so the map's placement leaves out a label one would cover and brings
// it back once it has room. Its ids start with the page's own prefix, so a
// change of theme or detail carries them over as it carries the reach.

const SOURCE = 'aleph-pin-room'
const LAYER = 'aleph-pin-room'

/** Keeps the boxes of `markers` on `map`, whose style has loaded. */
export function usePinRoom(map: MapLibreMap, markers: readonly RoomMarker[]): void {
  const data = useMemo(() => roomFeatures(markers), [markers])
  const latest = useRef(data)
  latest.current = data

  useEffect(() => {
    // A box's image, transparent, made the first time the map asks for it,
    // after a change of style too.
    const missing = (e: MapStyleImageMissingEvent) => {
      const size = roomImageSize(e.id)
      if (size === null || map.hasImage(e.id)) return
      map.addImage(e.id, { width: size.w, height: size.h, data: new Uint8Array(size.w * size.h * 4) })
    }
    map.on('styleimagemissing', missing)
    if (map.getSource(SOURCE) === undefined) map.addSource(SOURCE, { type: 'geojson', data: latest.current })
    if (map.getLayer(LAYER) === undefined) {
      map.addLayer({
        id: LAYER,
        type: 'symbol',
        source: SOURCE,
        layout: {
          'icon-image': ['get', 'image'],
          // Always placed, and nothing placed after it may overlap it: the
          // map's labels, placed after it since it is the top layer.
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
          'icon-anchor': 'center',
        },
      })
    }
    return () => {
      map.off('styleimagemissing', missing)
      // The map may be gone already, released while hidden.
      try {
        if (map.getLayer(LAYER) !== undefined) map.removeLayer(LAYER)
        if (map.getSource(SOURCE) !== undefined) map.removeSource(SOURCE)
      } catch {
        // why: nothing to take off a removed map.
      }
    }
  }, [map])

  useEffect(() => {
    void (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data)
  }, [map, data])
}

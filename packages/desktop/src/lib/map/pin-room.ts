// The room the pins take from the map's own labels (the backlog, 01a1ec4c-d1e8,
// your answer of 2026-11-18): a name the map writes where a pin stands hides
// while the pin covers it, and shows again as soon as a zoom or a pan gives it
// room. Each marker on the map has an invisible box of its size in a symbol
// layer above the map's labels, which MapLibre places first: a label that
// would overlap one is left out by the map's own placement, at every frame,
// with its own fade. The markers stay MapLibre markers; the boxes only claim
// their room. `usePinRoom` keeps the layer.

import { footprint } from './clusters.js'

/** The surface ring a marker draws past its fill (`map.css`): a place's, a group's, the selected one's. */
const RING = { place: 2, group: 3, selected: 4 } as const
/** How much the selected marker grows (`map.css`): a pin, a dot. */
const SELECTED_SCALE = { pin: 1.15, dot: 1.2 } as const

/** The room a marker takes on screen, its ring and the selected one's growth included, in whole CSS pixels. */
export function markerRoom(notes: number, group: boolean, selected: boolean): { w: number; h: number } {
  const { w, h } = footprint(notes, group)
  const ring = selected ? RING.selected : group ? RING.group : RING.place
  const scale = selected ? (notes > 0 ? SELECTED_SCALE.pin : SELECTED_SCALE.dot) : 1
  return { w: Math.ceil((w + 2 * ring) * scale), h: Math.ceil((h + 2 * ring) * scale) }
}

const IMAGE = 'aleph-pin-room-'

/** The name of a box's empty image, its size in it, made when the map asks for it. */
export function roomImage({ w, h }: { w: number; h: number }): string {
  return `${IMAGE}${w}x${h}`
}

/** The size a box's image name holds, or null for an image of the map's own. */
export function roomImageSize(id: string): { w: number; h: number } | null {
  const m = /^aleph-pin-room-(\d+)x(\d+)$/.exec(id)
  return m === null ? null : { w: Number(m[1]), h: Number(m[2]) }
}

/** A marker the map shows: where it stands, and the room it takes. */
export interface RoomMarker {
  lng: number
  lat: number
  w: number
  h: number
}

/** The boxes as MapLibre takes them: points, each naming its image. */
export interface RoomFeatures {
  type: 'FeatureCollection'
  features: Array<{ type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: { image: string } }>
}

/** The boxes' points, each naming its image. */
export function roomFeatures(markers: readonly RoomMarker[]): RoomFeatures {
  return {
    type: 'FeatureCollection',
    features: markers.map((m) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [m.lng, m.lat] },
      properties: { image: roomImage(m) },
    })),
  }
}

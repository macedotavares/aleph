import { describe, expect, it } from 'vitest'
import { footprint } from './clusters.js'
import { markerRoom, roomFeatures, roomImage, roomImageSize } from './pin-room.js'

describe('markerRoom', () => {
  it('is the marker with its ring, the selected one grown as it draws', () => {
    // A pin of 7 notes: 26 by 26, a 2 px ring each side.
    expect(markerRoom(7, false, false)).toEqual({ w: 30, h: 30 })
    // A group's ring is 3 px; 1,234 notes widen the capsule.
    const wide = footprint(1234, true)
    expect(markerRoom(1234, true, false)).toEqual({ w: wide.w + 6, h: wide.h + 6 })
    // The selected pin grows 1.15 with its 4 px ring; a dot 1.2.
    expect(markerRoom(7, false, true)).toEqual({ w: Math.ceil(34 * 1.15), h: Math.ceil(34 * 1.15) })
    expect(markerRoom(0, false, true)).toEqual({ w: Math.ceil(18 * 1.2), h: Math.ceil(18 * 1.2) })
    expect(markerRoom(0, false, false)).toEqual({ w: 14, h: 14 })
  })
})

describe('the boxes’ images', () => {
  it('name their size, and read it back; the map’s own images read as none', () => {
    expect(roomImageSize(roomImage({ w: 30, h: 30 }))).toEqual({ w: 30, h: 30 })
    expect(roomImageSize(roomImage({ w: 52, h: 32 }))).toEqual({ w: 52, h: 32 })
    expect(roomImageSize('circle_11_black')).toBeNull()
    expect(roomImageSize('aleph-pin-room-x')).toBeNull()
  })

  it('stand at their markers, each naming its image', () => {
    expect(roomFeatures([{ lng: -8.61, lat: 41.15, w: 30, h: 30 }])).toEqual({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [-8.61, 41.15] }, properties: { image: 'aleph-pin-room-30x30' } }],
    })
  })
})

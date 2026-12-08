// A map piece cut from the built-in one above it (docs/plans/map-section.md,
// part 5): with the web's detail on and no network, an area never seen past
// zoom 5 still draws its coast, borders and roads, coarse, under your pins.
// The built-in zoom-5 piece's features are read as GeoJSON and indexed by
// GeoJSON-VT, MapLibre's own cutter, which clips and scales any child of it;
// each child is written back as a vector tile. The cutter runs on a thread of
// its own (`tile-cut-worker.ts`); this module is plain, so the tests run it
// in place.

import { VectorTile } from '@mapbox/vector-tile'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { PbfReader } from 'pbf'
import { MAP_WEB_MAX_ZOOM } from '@aleph/shared'

const EXTENT = 4096

/** A built-in piece's layers, indexed once, from which any piece under it is cut. */
export class TileCutter {
  private readonly layers = new Map<string, GeoJSONVT>()

  /** `raw`: the parent piece, unzipped; at zoom `z`, column `x`, row `y`. */
  constructor(raw: Uint8Array, z: number, x: number, y: number) {
    const tile = new VectorTile(new PbfReader(raw))
    for (const [name, layer] of Object.entries(tile.layers)) {
      const features = []
      for (let i = 0; i < layer.length; i++) features.push(layer.feature(i).toGeoJSON(x, y, z))
      if (features.length === 0) continue
      this.layers.set(
        name,
        new GeoJSONVT(
          { type: 'FeatureCollection', features },
          {
            maxZoom: MAP_WEB_MAX_ZOOM,
            indexMaxZoom: z,
            tolerance: 3,
            extent: EXTENT,
            buffer: 64,
          },
        ),
      )
    }
  }

  /** The piece at (z, x, y), under the parent, as a vector tile; empty where nothing reaches it. */
  cut(z: number, x: number, y: number): Uint8Array {
    const out: Record<string, NonNullable<ReturnType<GeoJSONVT['getTile']>>> = {}
    for (const [name, index] of this.layers) {
      const tile = index.getTile(z, x, y)
      if (tile !== null && tile.features.length > 0) out[name] = tile
    }
    return fromGeojsonVt(out, { version: 2, extent: EXTENT })
  }
}

/** The built-in ancestor of a piece: its column and row at `parentZ`. */
export function ancestor(z: number, x: number, y: number, parentZ: number): { z: number; x: number; y: number } {
  const shift = z - parentZ
  return { z: parentZ, x: x >> shift, y: y >> shift }
}

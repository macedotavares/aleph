import type { GraphShape } from './held-graph.js'
import { seedLocal } from './graph-local.js'
import { isLocal } from './graph-runs.js'

/** A node's seed (EA14d, part 3: by its slot, the window holding no id): murmur3's finaliser. */
export function slotHash(slot: number): number {
  let h = (slot ^ 0x9e3779b9) >>> 0
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

// A node with no place and no placed neighbour starts on a disc sized to the
// graph, by its slot's hash: the first layout spreads it from there (EA14d).
// The disc a window's size gave a million nodes no room.
export function seedPosition(hash: number, count: number): { x: number; y: number } {
  const angle = ((hash & 0xffff) / 0xffff) * Math.PI * 2
  const radius = Math.sqrt(((hash >>> 16) & 0xffff) / 0xffff) * Math.max(200, Math.sqrt(count) * 18)
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

/** The scene showing, by slot: where a local graph's nodes start. */
export interface ShownScene {
  indexOf: Int32Array
  x: Float64Array
  y: Float64Array
}

/** The map's scene as the local graph opened over it, with the places its layout saved. */
export interface MapScene {
  shape: GraphShape
  x: Float64Array
  y: Float64Array
  saved: Uint8Array
}

/**
 * Where each node starts: its saved place; else beside its placed
 * neighbours, so a node new to the graph lands by its cluster, where the
 * neighbourhood's settle (every placed node held) has the warmth to
 * finish it; else on the seed's disc. A local graph's nodes start where
 * the scene showing has them (`seedLocal`): on the map as it opens, in
 * the last local graph after.
 */
export function seedPlaces(
  graph: GraphShape,
  lastScene: ShownScene | null,
  mapScene: MapScene | null,
  linkDistance: number,
): { x: Float64Array; y: Float64Array; placed: Uint8Array } {
  if (isLocal(graph)) {
    const last = lastScene
    const seeds = seedLocal(
      graph,
      (slot) => {
        const i = last !== null && slot < last.indexOf.length ? Number(last.indexOf[slot]) : -1
        return i < 0 || last === null ? null : [Number(last.x[i]), Number(last.y[i])]
      },
      slotHash,
      linkDistance,
    )
    return { x: seeds.x, y: seeds.y, placed: seeds.known }
  }
  const data = graph
  const n = data.slots.length
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const placed = new Uint8Array(n)
  // The map back from a local graph, on the shape it left (EA14e): its
  // scene's places, which its layout saved since the shape was made. A
  // shape keeps the places it was made with, and a part that moves only
  // places makes none.
  const left = mapScene?.shape === data ? mapScene : null
  for (let i = 0; i < n; i++) {
    if (left !== null && left.saved[i] !== 0) {
      placed[i] = 1
      x[i] = Number(left.x[i])
      y[i] = Number(left.y[i])
    } else if (!Number.isNaN(Number(data.x[i])) && !Number.isNaN(Number(data.y[i]))) {
      placed[i] = 1
      x[i] = Number(data.x[i])
      y[i] = Number(data.y[i])
    }
  }
  for (let i = 0; i < n; i++) {
    if (placed[i] !== 0) continue
    // At the centroid of its placed neighbours, with a little jitter so
    // several new nodes linked to one neighbour don't stack.
    let sx = 0
    let sy = 0
    let count = 0
    for (let k = Number(data.firstNeighbour[i]); k < Number(data.firstNeighbour[i + 1]); k++) {
      const j = Number(data.neighbours[k])
      if (placed[j] === 0) continue
      sx += Number(data.x[j])
      sy += Number(data.y[j])
      count++
    }
    const hash = slotHash(Number(data.slots[i]))
    if (count > 0) {
      x[i] = sx / count + ((hash & 0xff) / 0xff - 0.5) * 40
      y[i] = sy / count + (((hash >>> 8) & 0xff) / 0xff - 0.5) * 40
      continue
    }
    const seed = seedPosition(hash, n)
    x[i] = seed.x
    y[i] = seed.y
  }
  return { x, y, placed }
}

// A run's data for cosmos.gl, built off the window's thread (EA14d, part 4b;
// docs/plans/ea14-the-graph-at-a-million.md). cosmos.gl's `applyData` builds
// its textures on the thread that calls it, one node and one link at a time:
// at a million nodes 710 to 860 ms of the window's thread each time a run of
// the whole graph starts. `buildLoad` builds the same arrays on a thread of
// its own (graph-load.worker.ts), from the same random numbers drawn in the
// same order, and `GraphSimulation.loadPrepared` (the patch,
// patches/@cosmos.gl__graph@3.5.1.patch) uploads them with no loop of its
// own. `graph-load.test.ts` holds each array to the one cosmos.gl's own
// `create` builds from the same numbers.

/**
 * The random numbers cosmos.gl's forces draw, as its store's `random` (its
 * `float`): sfc32, whose state is four integers, so a thread can carry on
 * from where the window's stands and hand the state back. cosmos.gl's own,
 * the `random` package over seedrandom, keeps its state in a closure, and
 * memoizes a distribution by a string at each draw: two million draws for
 * the repulsion's texture took most of its 140 to 200 ms.
 */
export class LayoutRandom {
  private a = 0
  private b = 0
  private c = 0
  private d = 0

  constructor(seed = 1) {
    this.a = 0x9e3779b9
    this.b = 0x243f6a88
    this.c = 0xb7e15162
    this.d = seed | 0
    for (let k = 0; k < 12; k++) this.next()
  }

  /** In [0, 1). */
  next(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0
    this.d = (this.d + 1) | 0
    this.a = this.b ^ (this.b >>> 9)
    this.b = (this.c + (this.c << 3)) | 0
    this.c = (this.c << 21) | (this.c >>> 11)
    this.c = (this.c + t) | 0
    return (t >>> 0) / 4294967296
  }

  /** cosmos.gl's draw (`store.getRandomFloat`): uniform in [min, max). */
  float(min: number, max: number): number {
    return this.next() * (max - min) + min
  }

  /** cosmos.gl's store reseeds by a clone (`addRandomSeed`). */
  clone(seed?: number): LayoutRandom {
    const r = new LayoutRandom(seed ?? 1)
    if (seed === undefined) r.state = this.state
    return r
  }

  get state(): number[] {
    return [this.a, this.b, this.c, this.d]
  }

  set state(s: number[]) {
    this.a = Number(s[0]) | 0
    this.b = Number(s[1]) | 0
    this.c = Number(s[2]) | 0
    this.d = Number(s[3]) | 0
  }
}

/** A run's data as the window has it. */
export interface LoadInput {
  /** Each node's place in the run's space, x then y. */
  positions: Float32Array
  /** Each node's size (twice its radius) in the run's space. */
  sizes: Float32Array
  /** 1 holds a node where it stands. */
  pinned: Uint8Array
  /** Pairs of the run's indices. */
  links: Float32Array
  /** The random numbers' state before the load. */
  random: number[]
}

/** One link direction's textures (cosmos.gl's `ForceLink.create`). */
interface LinkData {
  /** Per node's texel: its first link's texel in the links' textures, and its count. */
  first: Float32Array
  /** Per link's texel: the other end's texel. */
  indices: Float32Array
  /** Per link's texel: its bias, which end moves more, and its strength. */
  bias: Float32Array
  /** Per link's texel: a random number, its rest length's share of the variation. */
  random: Float32Array
  /** The most links a node has this way. */
  most: number
}

/** What `GraphSimulation.loadPrepared` takes (the patch). */
export interface LoadData {
  positions: Float32Array
  sizes: Float32Array
  links: Float32Array
  /** The pinned nodes' indices (cosmos.gl's `inputPinnedPoints`). */
  pinned: Int32Array
  pointsTextureSize: number
  linksTextureSize: number
  /** Per node's texel: x, y, its index (cosmos.gl's position texture). */
  places: Float32Array
  /** Per node's texel: 1 for a pinned node (its pinned status texture). */
  pinnedTexels: Float32Array
  /** A node whose place isn't a number: cosmos.gl's exit texture then needs every node. */
  absent: boolean
  /** Per texel: a tiny random push (the repulsion's random values). */
  repulsion: Float32Array
  /** cosmos.gl's "incoming" pass, which reads the links by their source, and "outgoing", by their target. */
  linkIn: LinkData | null
  linkOut: LinkData | null
  /** Per node's texel: its size (the collision's size texture), and the largest. */
  collisionSizes: Float32Array
  mostSize: number
  /** The random numbers' state after the load. */
  random: number[]
}

/** Every buffer a load holds, for a hand-over between threads. */
export function loadBuffers(data: LoadData): ArrayBuffer[] {
  const out = [data.positions, data.sizes, data.links, data.pinned, data.places, data.pinnedTexels, data.repulsion, data.collisionSizes]
  for (const l of [data.linkIn, data.linkOut]) if (l) out.push(l.first, l.indices, l.bias, l.random)
  return [...new Set(out.map(a => a.buffer as ArrayBuffer))]
}

/** A link's end that cosmos.gl counts: a whole number naming a node (its `isPointIndex`). */
function isNode(i: number, n: number): boolean {
  return Number.isInteger(i) && i >= 0 && i < n
}

/**
 * The run's data as cosmos.gl's `applyData` builds it for a simulation:
 * `updateTextureSizes`; the places' texels (`Points.updatePositions`) and
 * the pinned (`updatePinnedStatus`); the repulsion's random values
 * (`ForceManyBody.create`, two numbers a texel); the links grouped by each
 * end (`_groupLinksByPoint`), the nodes' links counted (`_calculateDegrees`)
 * and each direction's textures (`ForceLink.create`, a number a link); the
 * collision's sizes (`ForceCollision.create`). The random numbers are drawn
 * in cosmos.gl's order: the repulsion, then "incoming", then "outgoing".
 */
export function buildLoad(input: LoadInput): LoadData {
  const { positions, sizes, pinned, links } = input
  const n = positions.length / 2
  const random = new LayoutRandom()
  random.state = input.random
  const pts = Math.ceil(Math.sqrt(n))
  const linkCount = links.length / 2
  const lts = Math.ceil(Math.sqrt(linkCount * 2))
  const texels = pts * pts

  const places = new Float32Array(texels * 4)
  let absent = false
  for (let k = 0; k < n; k++) {
    const x = Number(positions[2 * k]), y = Number(positions[2 * k + 1])
    const gone = Number.isNaN(x) || Number.isNaN(y)
    if (gone) absent = true
    places[k * 4] = gone ? NaN : x
    places[k * 4 + 1] = gone ? NaN : y
    places[k * 4 + 2] = k
  }

  const pinnedTexels = new Float32Array(texels * 4)
  let pinnedCount = 0
  for (let k = 0; k < n; k++) if (pinned[k] !== 0) pinnedCount++
  const pinnedList = new Int32Array(pinnedCount)
  for (let k = 0, j = 0; k < n; k++) {
    if (pinned[k] === 0) continue
    pinnedList[j++] = k
    pinnedTexels[k * 4] = 1
  }

  const repulsion = new Float32Array(texels * 4)
  if (pts > 0) {
    for (let l = 0; l < texels; l++) {
      repulsion[l * 4] = random.float(-1, 1) * 1e-5
      repulsion[l * 4 + 1] = random.float(-1, 1) * 1e-5
    }
  }

  let linkIn: LinkData | null = null
  let linkOut: LinkData | null = null
  if (pts > 0 && lts > 0) {
    const bySource = new Uint32Array(n + 1)
    const byTarget = new Uint32Array(n + 1)
    for (let h = 0; h < linkCount; h++) {
      const s = Number(links[2 * h]), t = Number(links[2 * h + 1])
      if (!isNode(s, n) || !isNode(t, n)) continue
      bySource[s + 1] = Number(bySource[s + 1]) + 1
      byTarget[t + 1] = Number(byTarget[t + 1]) + 1
    }
    const degree = new Float64Array(n)
    for (let k = 0; k < n; k++) degree[k] = Number(bySource[k + 1]) + Number(byTarget[k + 1])
    for (let k = 0; k < n; k++) {
      bySource[k + 1] = Number(bySource[k + 1]) + Number(bySource[k])
      byTarget[k + 1] = Number(byTarget[k + 1]) + Number(byTarget[k])
    }
    const total = Number(bySource[n])
    const targets = new Uint32Array(total)
    const sources = new Uint32Array(total)
    const atSource = bySource.slice(0, n)
    const atTarget = byTarget.slice(0, n)
    for (let h = 0; h < linkCount; h++) {
      const s = Number(links[2 * h]), t = Number(links[2 * h + 1])
      if (!isNode(s, n) || !isNode(t, n)) continue
      targets[Number(atSource[s])] = t
      atSource[s] = Number(atSource[s]) + 1
      sources[Number(atTarget[t])] = s
      atTarget[t] = Number(atTarget[t]) + 1
    }
    linkIn = linkTextures(bySource, targets, degree, n, pts, lts, random)
    linkOut = linkTextures(byTarget, sources, degree, n, pts, lts, random)
  }

  const collisionSizes = new Float32Array(texels * 4)
  let mostSize = -Infinity
  for (let k = 0; k < n; k++) {
    const s = Number(sizes[k])
    collisionSizes[k * 4] = s
    if (s > mostSize) mostSize = s
  }

  return {
    positions,
    sizes,
    links,
    pinned: pinnedList,
    pointsTextureSize: pts,
    linksTextureSize: lts,
    places,
    pinnedTexels,
    absent,
    repulsion,
    linkIn,
    linkOut,
    collisionSizes,
    mostSize,
    random: random.state,
  }
}

/**
 * One direction's textures: each node's links, in the order the links were
 * given, laid one a texel in node order; a link's bias the other end's share
 * of the two ends' links, its strength one over the root of the fewer.
 */
function linkTextures(
  offsets: Uint32Array,
  ends: Uint32Array,
  degree: Float64Array,
  n: number,
  pts: number,
  lts: number,
  random: LayoutRandom,
): LinkData {
  const first = new Float32Array(pts * pts * 4)
  const indices = new Float32Array(lts * lts * 4)
  const bias = new Float32Array(lts * lts * 4)
  const rand = new Float32Array(lts * lts * 4)
  let most = 0
  for (let x = 0; x < n; x++) {
    const from = Number(offsets[x]), to = Number(offsets[x + 1]), count = to - from
    if (count === 0) continue
    first[x * 4] = from % lts
    first[x * 4 + 1] = Math.floor(from / lts)
    first[x * 4 + 2] = count
    const mine = Number(degree[x])
    for (let f = from; f < to; f++) {
      const other = Number(ends[f])
      indices[f * 4] = other % pts
      indices[f * 4 + 1] = Math.floor(other / pts)
      const theirs = Number(degree[other])
      const sum = theirs + mine
      bias[f * 4] = sum !== 0 ? theirs / sum : 0.5
      bias[f * 4 + 1] = Math.sqrt(1 / Math.max(Math.min(theirs, mine), 1))
      rand[f * 4] = random.float(0, 1)
    }
    if (count > most) most = count
  }
  return { first, indices, bias, random: rand, most }
}

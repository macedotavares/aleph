// A run's data built off the window's thread (EA14d, part 4b; lib/graph-load.ts)
// is what cosmos.gl's own `applyData` builds from the same random numbers:
// cosmos.gl's forces run here on a stand-in device that keeps what each
// texture is given, and each array `buildLoad` makes is held to it.

import { describe, expect, it } from 'vitest'
import { GraphSimulation } from '@cosmos.gl/graph'
import { buildLoad, LayoutRandom } from './graph-load'
import { present } from '@aleph/shared'

/** A texture that keeps what it's given. */
class Kept {
  destroyed = false
  data: Float32Array | null = null
  constructor(readonly width: number, readonly height: number) {}
  copyImageData(o: { data: Float32Array }) {
    this.data = new Float32Array(o.data)
  }
  writeData(data: Float32Array) {
    this.data = new Float32Array(data)
  }
  destroy() {
    this.destroyed = true
  }
}

/** Enough of a luma.gl device for cosmos.gl's simulation to build its data. */
function standInDevice() {
  const nothing = () => ({ destroy() {}, destroyed: false, write() {}, setAttributes() {}, setBindings() {}, setUniforms() {} })
  return {
    info: { type: 'none' },
    limits: { maxTextureDimension2D: 16384 },
    createTexture: (o: { width: number; height: number }) => new Kept(o.width, o.height),
    createBuffer: (o: { data?: ArrayBufferView; byteLength?: number }) => ({ ...nothing(), byteLength: o.data?.byteLength ?? o.byteLength ?? 0 }),
    createFramebuffer: nothing,
    getTextureFormatInfo: () => ({ bytesPerPixel: 16 }),
  }
}

interface Inner {
  store: { random: unknown; pointsTextureSize: number; linksTextureSize: number }
  data: { update(): void }
  points: unknown
  forceManyBody: { create(): void; randomValuesTexture: Kept }
  forceLinkIncoming: LinkInner
  forceLinkOutgoing: LinkInner
  forceCollision: { create(): void; sizeTexture: Kept }
  updateTextureSizes(): void
}
interface LinkInner {
  create(direction: string): void
  maxPointDegree: number
  linkFirstIndicesAndAmountTexture: Kept
  indicesTexture: Kept
  biasAndStrengthTexture: Kept
  randomDistanceTexture: Kept
}

/** cosmos.gl's own data for a run, from the random numbers' `state`. */
async function cosmosLoad(positions: Float32Array, sizes: Float32Array, links: Float32Array, state: number[]) {
  const sim = new GraphSimulation({ spaceSize: 4096, enableSimulation: true, rescalePositions: false }, Promise.resolve(standInDevice() as never))
  await sim.ready
  const s = sim as unknown as Inner
  const random = new LayoutRandom()
  random.state = state
  s.store.random = random
  sim.setPointPositions(positions, true)
  sim.setPointSizes(sizes)
  sim.setLinks(links)
  // applyData's data steps, without the drawing's buffers (the stand-in has no programs).
  s.data.update()
  s.updateTextureSizes()
  s.forceManyBody.create()
  s.forceLinkIncoming.create('incoming')
  s.forceLinkOutgoing.create('outgoing')
  s.forceCollision.create()
  return { s, random: random.state }
}

/** A random graph of `n` nodes, some hubs, a few links repeated and a few left out of range. */
function graph(n: number, seed: number) {
  let r = seed
  const rand = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296)
  const positions = new Float32Array(2 * n)
  const sizes = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    positions[2 * k] = rand() * 4000
    positions[2 * k + 1] = rand() * 4000
    sizes[k] = 4 + rand() * 20
  }
  const pairs: number[] = []
  for (let k = 1; k < n; k++) {
    pairs.push(k, rand() < 0.3 ? Math.floor(rand() * Math.min(k, 5)) : Math.floor(rand() * k))
    if (rand() < 0.2) pairs.push(Math.floor(rand() * n), k)
  }
  pairs.push(3, 3, 1, 2, 1, 2)
  return { positions, sizes, links: Float32Array.from(pairs) }
}

describe('buildLoad', () => {
  for (const [n, seed] of [[1, 1], [7, 2], [500, 3], [5000, 4]] as const) {
    it(`builds what cosmos.gl builds from the same random numbers (${n} nodes)`, async () => {
      const { positions, sizes, links } = graph(n, seed)
      const pinned = new Uint8Array(n)
      for (let k = 0; k < n; k += 7) pinned[k] = 1
      const state = new LayoutRandom(seed * 11).state
      const { s, random } = await cosmosLoad(positions, sizes, links, state)
      const data = buildLoad({ positions, sizes, pinned, links, random: state })

      expect(data.pointsTextureSize).toBe(s.store.pointsTextureSize)
      expect(data.linksTextureSize).toBe(s.store.linksTextureSize)
      expect(data.repulsion).toEqual(s.forceManyBody.randomValuesTexture.data)
      for (const [mine, theirs] of [[data.linkIn, s.forceLinkIncoming], [data.linkOut, s.forceLinkOutgoing]] as const) {
        expect(mine).not.toBeNull()
        expect(present(mine).most).toBe(theirs.maxPointDegree)
        expect(present(mine).first).toEqual(theirs.linkFirstIndicesAndAmountTexture.data)
        expect(present(mine).indices).toEqual(theirs.indicesTexture.data)
        expect(present(mine).bias).toEqual(theirs.biasAndStrengthTexture.data)
        expect(present(mine).random).toEqual(theirs.randomDistanceTexture.data)
      }
      expect(data.collisionSizes).toEqual(s.forceCollision.sizeTexture.data)
      // The numbers drawn, and in cosmos.gl's order: the state after is the same.
      expect(data.random).toEqual(random)
    })
  }

  it('lays each node in its texel: its place, its index, its pin', () => {
    const { positions, sizes, links } = graph(10, 5)
    const pinned = Uint8Array.from([0, 1, 0, 0, 1, 0, 0, 0, 0, 1])
    const data = buildLoad({ positions, sizes, pinned, links, random: new LayoutRandom().state })
    expect(data.pointsTextureSize).toBe(4)
    for (let k = 0; k < 10; k++) {
      expect(Array.from(data.places.subarray(4 * k, 4 * k + 4))).toEqual([positions[2 * k], positions[2 * k + 1], k, 0])
      expect(data.pinnedTexels[4 * k]).toBe(pinned[k])
    }
    expect(Array.from(data.pinned)).toEqual([1, 4, 9])
    expect(data.places.subarray(40).every(v => v === 0)).toBe(true)
    expect(data.absent).toBe(false)
  })

  it('takes a run with no links', () => {
    const data = buildLoad({ positions: new Float32Array(6), sizes: new Float32Array(3), pinned: new Uint8Array(3), links: new Float32Array(0), random: new LayoutRandom().state })
    expect(data.linksTextureSize).toBe(0)
    expect(data.linkIn).toBeNull()
    expect(data.linkOut).toBeNull()
  })
})

describe('LayoutRandom', () => {
  it('carries on from a state as the generator it came from does', () => {
    const a = new LayoutRandom(7)
    for (let k = 0; k < 100; k++) a.next()
    const b = new LayoutRandom()
    b.state = a.state
    for (let k = 0; k < 1000; k++) expect(b.next()).toBe(a.next())
  })
  it('draws in [min, max)', () => {
    const r = new LayoutRandom(3)
    for (let k = 0; k < 10_000; k++) {
      const v = r.float(-1, 1)
      expect(v).toBeGreaterThanOrEqual(-1)
      expect(v).toBeLessThan(1)
    }
  })
})

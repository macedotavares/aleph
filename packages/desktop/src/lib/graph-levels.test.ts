// The first layout's levels (EA14d, part 4; lib/graph-levels.ts): every shown
// node once, the best-connected first, each found from a node already taken,
// so each level is joined as the graph is; and where a level's nodes start.

import { describe, expect, it } from 'vitest'
import { layoutLevels, levelEnds, placeLevel } from './graph-levels'
import { present } from '@aleph/shared'

/** Each node's neighbours, once each, from pairs. */
function adjacency(n: number, pairs: Array<[number, number]>): { first: Int32Array; nb: Int32Array } {
  const lists: number[][] = Array.from({ length: n }, () => [])
  for (const [a, b] of pairs) {
    if (a === b || present(lists[a]).includes(b)) continue
    present(lists[a]).push(b)
    present(lists[b]).push(a)
  }
  const first = new Int32Array(n + 1)
  for (let i = 0; i < n; i++) first[i + 1] = present(first[i]) + present(lists[i]).length
  return { first, nb: Int32Array.from(lists.flat()) }
}

/** A random graph: a few hubs, most nodes linking one or two others, some small components apart. */
function randomGraph(n: number, seed: number): Array<[number, number]> {
  let s = seed
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const pairs: Array<[number, number]> = []
  const main = Math.floor(n * 0.8)
  for (let i = 1; i < main; i++) {
    const hub = Math.floor(rand() * Math.min(i, 8))
    pairs.push([i, rand() < 0.4 ? hub : Math.floor(rand() * i)])
    if (rand() < 0.3) pairs.push([i, Math.floor(rand() * i)])
  }
  // Pairs and threes apart from the rest, and a few alone.
  for (let i = main; i + 2 < n; i += 3) {
    pairs.push([i, i + 1])
    if (rand() < 0.5) pairs.push([i + 1, i + 2])
  }
  return pairs
}

describe('layoutLevels', () => {
  for (const seed of [1, 2, 3]) {
    it(`takes every shown node once, best-connected first, each from a node taken before it (seed ${seed})`, () => {
      const n = 3_000
      const pairs = randomGraph(n, seed)
      const { first, nb } = adjacency(n, pairs)
      const shown = new Uint8Array(n).fill(1)
      // Some nodes hidden by a switch: out of the order and the walk.
      for (let i = 0; i < n; i += 37) shown[i] = 0
      const levels = layoutLevels(shown, first, nb, 100, 4)
      const total = shown.reduce((a, b) => a + b, 0)
      expect(levels.order.length).toBe(total)
      expect(new Set(levels.order).size).toBe(total)
      const slips: string[] = []
      for (let i = 0; i < n; i++) {
        if (shown[i] === 0) {
          if (levels.rank[i] !== -1 || levels.parent[i] !== -1) slips.push(`hidden node ${i} was ranked or given a parent`)
        } else if (levels.order[present(levels.rank[i])] !== i) slips.push(`node ${i} is not at its rank`)
      }
      expect(slips).toEqual([])
      // A node's parent is a shown neighbour taken before it.
      const degree = (i: number) => {
        let d = 0
        for (let k = present(first[i]); k < present(first[i + 1]); k++) if (shown[present(nb[k])] !== 0) d++
        return d
      }
      for (const i of levels.order) {
        const p = present(levels.parent[i])
        if (p === -1) continue
        expect(shown[p]).toBe(1)
        expect(present(levels.rank[p])).toBeLessThan(present(levels.rank[i]))
        expect(Array.from(nb.subarray(present(first[i]), present(first[i + 1])))).toContain(p)
      }
      // The first node is the best-connected, and each component's first
      // is the best-connected node of those left.
      let most = -1
      for (let i = 0; i < n; i++) if (shown[i] !== 0) most = Math.max(most, degree(i))
      expect(degree(present(levels.order[0]))).toBe(most)
      // Joined as the graph is: every node of a level but its components'
      // first has its parent in that level.
      slips.length = 0
      for (const end of levels.ends) {
        for (let k = 0; k < end; k++) {
          const p = present(levels.parent[present(levels.order[k])])
          if (p !== -1 && !(present(levels.rank[p]) < end)) slips.push(`parent ${p} of the node at ${k} is past its level's end ${end}`)
        }
      }
      expect(slips).toEqual([])
      // A component's first node: no neighbour of it was taken before it.
      slips.length = 0
      for (const i of levels.order) {
        if (levels.parent[i] !== -1) continue
        for (let k = present(first[i]); k < present(first[i + 1]); k++) {
          const j = present(nb[k])
          if (shown[j] !== 0 && !(present(levels.rank[j]) > present(levels.rank[i]))) slips.push(`neighbour ${j} of the component's first ${i} came before it`)
        }
      }
      expect(slips).toEqual([])
      expect(levels.ends[levels.ends.length - 1]).toBe(total)
    })
  }

  it('is the same order each time', () => {
    const n = 2_000
    const { first, nb } = adjacency(n, randomGraph(n, 9))
    const shown = new Uint8Array(n).fill(1)
    const a = layoutLevels(shown, first, nb)
    const b = layoutLevels(shown, first, nb)
    expect(Array.from(a.order)).toEqual(Array.from(b.order))
  })

  it('takes a graph with no links, best-connected first being any order', () => {
    const n = 50
    const { first, nb } = adjacency(n, [])
    const levels = layoutLevels(new Uint8Array(n).fill(1), first, nb, 10, 2)
    expect(Array.from(levels.order)).toEqual(Array.from({ length: n }, (_, i) => i))
    expect(levels.parent.every(p => p === -1)).toBe(true)
  })
})

describe('levelEnds', () => {
  it('grows by the ratio, its last level every node', () => {
    expect(levelEnds(1_000_461)).toEqual([2_000, 16_000, 128_000, 1_000_461])
    expect(levelEnds(340_000)).toEqual([2_000, 16_000, 128_000, 340_000])
    expect(levelEnds(100_749)).toEqual([2_000, 16_000, 100_749])
  })
  it('folds a last level less than twice the one before into it', () => {
    expect(levelEnds(20_000)).toEqual([2_000, 20_000])
    expect(levelEnds(130_000)).toEqual([2_000, 16_000, 130_000])
    expect(levelEnds(3_000)).toEqual([3_000])
    expect(levelEnds(1_500)).toEqual([1_500])
  })
})

describe('placeLevel', () => {
  it('starts a node beside its placed neighbours, a component apart on a ring outside the placed reach', () => {
    const n = 2_000
    const pairs = randomGraph(n, 4)
    const { first, nb } = adjacency(n, pairs)
    const levels = layoutLevels(new Uint8Array(n).fill(1), first, nb, 200, 4)
    const x = new Float64Array(n).fill(NaN)
    const y = new Float64Array(n).fill(NaN)
    const spread = 35
    const hash = (i: number) => Math.imul(i + 1, 0x9e3779b1) >>> 0
    let from = 0
    const slips: string[] = []
    for (const to of levels.ends) {
      // The placed reach before the level.
      let cx = 0, cy = 0, reach = 0
      for (let k = 0; k < from; k++) { cx += present(x[present(levels.order[k])]); cy += present(y[present(levels.order[k])]) }
      if (from > 0) { cx /= from; cy /= from }
      for (let k = 0; k < from; k++) reach = Math.max(reach, Math.hypot(present(x[present(levels.order[k])]) - cx, present(y[present(levels.order[k])]) - cy))
      placeLevel(levels, from, to, first, nb, x, y, spread, hash)
      for (let k = from; k < to; k++) {
        const i = present(levels.order[k])
        expect(Number.isFinite(present(x[i])) && Number.isFinite(present(y[i]))).toBe(true)
        let sx = 0, sy = 0, c = 0
        for (let e = present(first[i]); e < present(first[i + 1]); e++) {
          const j = present(nb[e])
          if (present(levels.rank[j]) < k) { sx += present(x[j]); sy += present(y[j]); c++ }
        }
        if (c > 0) {
          if (!(Math.hypot(present(x[i]) - sx / c, present(y[i]) - sy / c) <= spread + 1e-9)) slips.push(`node ${i} is past the spread from its placed neighbours`)
        } else if (k === 0) {
          if (!Object.is(x[i], 0) || !Object.is(y[i], 0)) slips.push(`the first node ${i} is not at the origin`)
        } else if (from > 0 && !(Math.hypot(present(x[i]) - cx, present(y[i]) - cy) >= reach - 1e-9)) {
          // Outside what the levels before placed.
          slips.push(`node ${i} is inside what the levels before placed`)
        }
      }
      from = to
    }
    expect(slips).toEqual([])
  })
})

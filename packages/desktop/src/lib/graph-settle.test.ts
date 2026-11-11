import { forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { describe, expect, it } from 'vitest'
import { SETTLE_ALPHA_MIN, SETTLE_DECAY, settle, settleNodes, type SettleForces } from './graph-settle'

const FORCES: SettleForces = { linkDistance: 70, linkStrength: 0.4, charge: -30 * 7.3, distanceMax: 400, collidePad: 3 }

function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

/** A graph laid out by today's whole layout: places, radii, links. */
function laidOut(n: number, seed: number) {
  const rand = rng(seed)
  const links: number[] = []
  for (let i = 1; i < n; i++) {
    links.push(i, Math.floor(rand() * i))
    if (rand() < 0.3) links.push(i, Math.floor(rand() * n))
  }
  const r = new Float64Array(n)
  for (let i = 0; i < n; i++) r[i] = 3 + rand() * 8
  type N = SimulationNodeDatum & { i: number }
  const nodes: N[] = Array.from({ length: n }, (_, i) => ({ i, x: (rand() - 0.5) * 2000, y: (rand() - 0.5) * 2000 }))
  const edges: SimulationLinkDatum<N>[] = []
  for (let e = 0; e < links.length; e += 2) edges.push({ source: links[e]!, target: links[e + 1]! })
  const sim = forceSimulation(nodes)
    .stop()
    .force('link', forceLink(edges).distance(FORCES.linkDistance).strength(FORCES.linkStrength))
    .force('charge', forceManyBody().strength(FORCES.charge).distanceMax(FORCES.distanceMax))
    .force('collide', forceCollide<N>().radius(d => r[d.i]! + FORCES.collidePad))
  for (let t = 0; t < 300; t++) sim.tick()
  return {
    x: Float64Array.from(nodes, d => d.x!),
    y: Float64Array.from(nodes, d => d.y!),
    r,
    links: Int32Array.from(links),
  }
}

/** Today's settle: every node in the layout, all but the free ones pinned. */
function wholeSettle(g: { x: Float64Array; y: Float64Array; r: Float64Array; links: Int32Array }, free: Set<number>, anchorK: Map<number, number>, alpha: number, theta = 0.9) {
  type N = SimulationNodeDatum & { i: number }
  const nodes: N[] = Array.from(g.x, (x, i) => (free.has(i) ? { i, x, y: g.y[i]! } : { i, x, y: g.y[i]!, fx: x, fy: g.y[i]! }))
  const edges: SimulationLinkDatum<N>[] = []
  for (let e = 0; e < g.links.length; e += 2) edges.push({ source: g.links[e]!, target: g.links[e + 1]! })
  const ax = Float64Array.from(g.x)
  const ay = Float64Array.from(g.y)
  const sim = forceSimulation(nodes)
    .stop()
    .force('link', forceLink(edges).distance(FORCES.linkDistance).strength(FORCES.linkStrength))
    .force('charge', forceManyBody().strength(FORCES.charge).distanceMax(FORCES.distanceMax).theta(theta))
    .force('collide', forceCollide<N>().radius(d => g.r[d.i]! + FORCES.collidePad))
    .force('anchor', (a: number) => {
      for (const d of nodes) {
        const k = anchorK.get(d.i) ?? 0
        if (k === 0 || d.fx != null) continue
        d.vx = (d.vx ?? 0) + (ax[d.i]! - d.x!) * k * a
        d.vy = (d.vy ?? 0) + (ay[d.i]! - d.y!) * k * a
      }
    })
    .alpha(alpha)
    .alphaDecay(SETTLE_DECAY)
    .alphaMin(SETTLE_ALPHA_MIN)
  while (sim.alpha() >= sim.alphaMin()) sim.tick()
  return { x: Float64Array.from(nodes, d => d.x!), y: Float64Array.from(nodes, d => d.y!) }
}

/** The settle of `free` among the nodes `settleNodes` picks, in scene indices. */
function localSettle(g: ReturnType<typeof laidOut>, free: number[], anchorK: Map<number, number>, alpha: number, reach = FORCES.distanceMax, theta = 0.9) {
  const hidden = new Uint8Array(g.x.length)
  const degree = new Int32Array(g.x.length)
  const linked = new Set<number>()
  const isFreeNode = new Set(free)
  for (let e = 0; e < g.links.length; e += 2) {
    const a = g.links[e]!
    const b = g.links[e + 1]!
    degree[a]!++
    degree[b]!++
    if (isFreeNode.has(a)) linked.add(b)
    if (isFreeNode.has(b)) linked.add(a)
  }
  const nodes = settleNodes(g.x, g.y, hidden, free, reach, linked)
  const local = new Map<number, number>()
  nodes.forEach((i, k) => local.set(i, k))
  const links: number[] = []
  for (let e = 0; e < g.links.length; e += 2) {
    const a = local.get(g.links[e]!)
    const b = local.get(g.links[e + 1]!)
    if (a !== undefined && b !== undefined) links.push(a, b)
  }
  const isFree = new Set(free)
  const run = settle({
    x: Float64Array.from(nodes, i => g.x[i]!),
    y: Float64Array.from(nodes, i => g.y[i]!),
    r: Float64Array.from(nodes, i => g.r[i]!),
    free: Uint8Array.from(nodes, i => (isFree.has(i) ? 1 : 0)),
    anchorX: Float64Array.from(nodes, i => g.x[i]!),
    anchorY: Float64Array.from(nodes, i => g.y[i]!),
    anchorK: Float64Array.from(nodes, i => anchorK.get(i) ?? 0),
    links: Int32Array.from(links),
    degree: Int32Array.from(nodes, i => degree[i]!),
    forces: { ...FORCES, theta },
    alpha,
  })
  let ticks = 0
  while (run.tick()) ticks++
  const x = Float64Array.from(g.x)
  const y = Float64Array.from(g.y)
  nodes.forEach((i, k) => {
    x[i] = run.x[k]!
    y[i] = run.y[k]!
  })
  return { x, y, ticks, held: nodes.length }
}

describe('settle', () => {
  it('moves only the nodes it frees', () => {
    const g = laidOut(400, 1)
    const free = [5, 6, 7]
    // A node dropped on another: the settle pushes them apart.
    g.x[5] = g.x[9]!
    g.y[5] = g.y[9]!
    const out = localSettle(g, free, new Map(), 0.3)
    for (let i = 0; i < g.x.length; i++) {
      if (free.includes(i)) continue
      expect(out.x[i]).toBe(g.x[i])
      expect(out.y[i]).toBe(g.y[i])
    }
    expect(out.ticks).toBeGreaterThan(20)
    expect(Math.hypot(out.x[5]! - g.x[5]!, out.y[5]! - g.y[5]!)).toBeGreaterThan(1)
  })

  it('pushes nodes dropped on one another apart', () => {
    const g = laidOut(400, 2)
    const free = [10, 11, 12, 13]
    for (const i of free) {
      g.x[i] = g.x[20]!
      g.y[i] = g.y[20]!
    }
    const out = localSettle(g, free, new Map(), 0.6)
    for (const i of [...free, 20]) {
      for (const j of [...free, 20]) {
        if (i === j) continue
        expect(Math.hypot(out.x[i]! - out.x[j]!, out.y[i]! - out.y[j]!)).toBeGreaterThan(1)
      }
    }
  })

  // Today's settle runs every node, the far ones pinned; this one holds only
  // those within the repulsion's reach and the free nodes' neighbours. Read
  // exactly, the repulsion of a node past its reach is nothing, so the two
  // land together (0.000 apart, holding 315 and 354 of 400 nodes). With d3's
  // approximation (theta 0.9) a far group pushes as one, and the groups
  // follow every node's place, the far ones too: there the two land up to
  // about 30 units apart at 600 nodes, a link being 70, where today's own
  // settle lands 16 to 17 units from the exact one.
  it('lands where the whole layout\'s settle lands, the repulsion read exactly', () => {
    for (const seed of [3, 4]) {
      const g = laidOut(400, seed)
      // A drag's release: the node, its neighbours nearly free, theirs anchored.
      const dropped = 17
      g.x[dropped]! += 150
      g.y[dropped]! -= 90
      const free = new Set<number>()
      const anchorK = new Map<number, number>()
      const near = (i: number) => {
        const out: number[] = []
        for (let e = 0; e < g.links.length; e += 2) {
          if (g.links[e] === i) out.push(g.links[e + 1]!)
          if (g.links[e + 1] === i) out.push(g.links[e]!)
        }
        return out
      }
      for (const a of near(dropped)) {
        if (a === dropped) continue
        free.add(a)
        anchorK.set(a, 0.1)
        for (const b of near(a)) {
          if (b === dropped || free.has(b)) continue
          free.add(b)
          anchorK.set(b, 0.8)
        }
      }
      const whole = wholeSettle(g, free, anchorK, 0.3, 0)
      const local = localSettle(g, [...free], anchorK, 0.3, FORCES.distanceMax, 0)
      let most = 0
      for (const i of free) most = Math.max(most, Math.hypot(whole.x[i]! - local.x[i]!, whole.y[i]! - local.y[i]!))
      expect(most).toBeLessThan(1)
      expect(local.held).toBeLessThan(g.x.length)
    }
  }, 30_000)

  it('holds every node to today\'s settle when it holds them all', () => {
    const g = laidOut(400, 6)
    const free = new Set([3, 4, 5, 30, 31])
    const anchorK = new Map([[3, 0.1], [30, 0.8]])
    g.x[3]! += 80
    const whole = wholeSettle(g, free, anchorK, 0.3)
    const local = localSettle(g, [...free], anchorK, 0.3, Infinity)
    let most = 0
    for (const i of free) most = Math.max(most, Math.hypot(whole.x[i]! - local.x[i]!, whole.y[i]! - local.y[i]!))
    expect(local.held).toBe(g.x.length)
    expect(most).toBeLessThan(0.1)
  })
})

describe('settleNodes', () => {
  it('takes the free nodes first, then the shown ones within reach of them', () => {
    const x = [0, 10, 500, 30, 2000]
    const y = [0, 0, 0, 0, 0]
    const hidden = [0, 0, 0, 1, 0]
    expect([...settleNodes(x, y, hidden, [1], 100)]).toEqual([1, 0])
    expect([...settleNodes(x, y, hidden, [1, 2], 100)]).toEqual([1, 2, 0])
  })
})

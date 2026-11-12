// A neighbourhood's settle (EA14d, docs/plans/ea14-the-graph-at-a-million.md):
// today's d3-force layout run on the nodes a gesture loosened (a drag's
// release: the node's neighbours and what lies under the drop; a few nodes
// new to the graph), the nodes around them held where they stand. A
// gesture's settle then costs what its neighbourhood holds at every size,
// and feels as the whole graph's layout did. cosmos.gl runs only what moves
// the whole graph (lib/graph-layout.ts).
//
// Runs on a thread of its own (graph-settle.worker.ts); pure, for tests.

import { forceCollide, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force'

/** Today's forces, as GraphView's tuning sets them. */
export interface SettleForces {
  linkDistance: number
  linkStrength: number
  /** The repulsion's strength, negative (d3's `forceManyBody().strength`). */
  charge: number
  /** The repulsion's reach. */
  distanceMax: number
  /** Added to each radius for the collision. */
  collidePad: number
  /**
   * The repulsion's approximation (d3's Barnes–Hut `theta`, 0.9 by default,
   * today's): a far group of nodes pushes as one. 0 reads every node.
   */
  theta?: number
}

/** The nodes a settle holds: those it moves (`free`), and those around them it holds still. */
export interface SettleInput {
  x: Float64Array
  y: Float64Array
  /** Radii, as drawn (the node size applied). */
  r: Float64Array
  /** 1: the settle moves it. */
  free: Uint8Array
  /** Where a free node is drawn back to, and how hard (0: not at all). */
  anchorX: Float64Array
  anchorY: Float64Array
  anchorK: Float64Array
  /** Pairs of indices into the above. */
  links: Int32Array
  /**
   * Each node's links in the whole graph: d3's link force shares a link's
   * pull between its ends by them, and a held node at the edge has links
   * the settle leaves out.
   */
  degree: Int32Array
  forces: SettleForces
  /** The warmth it starts at: today's drag restarts at 0.3. */
  alpha: number
  /**
   * A finish of the whole graph's layout past the size today's forces run
   * at (EA14d, part 1d): the collision alone, at full warmth, for this many
   * ticks. cosmos.gl's repulsion and collision leave discs piled up where
   * nodes are dense; this parts them.
   */
  collideOnly?: number
  /** Ticks as fast as they run, the places posted a frame's time apart: a finish. */
  fast?: boolean
}

/** Today's cooling: d3's alpha decays by 0.06 a tick and stops below 0.01. */
export const SETTLE_DECAY = 0.06
export const SETTLE_ALPHA_MIN = 0.01

interface Node extends SimulationNodeDatum {
  i: number
}

/** A settle, a tick at a time. `x` and `y` hold its places after each. */
export interface Settle {
  /** One tick; false once it has cooled. */
  tick(): boolean
  /** How far it has come, 0 to 1: its ticks, or its cooling. */
  progress(): number
  x: Float64Array
  y: Float64Array
}

export function settle(input: SettleInput): Settle {
  const { x, y, r, free, anchorX, anchorY, anchorK, links, forces } = input
  const n = x.length
  const nodes: Node[] = []
  for (let i = 0; i < n; i++) {
    const node: Node = { i, x: x[i]!, y: y[i]! }
    if (free[i] === 0) {
      node.fx = x[i]!
      node.fy = y[i]!
    }
    nodes.push(node)
  }
  // d3's `forceLink`, its pull shared by the whole graph's degrees.
  const linkForce = (alpha: number) => {
    const { linkDistance, linkStrength } = forces
    for (let e = 0; e + 1 < links.length; e += 2) {
      const source = nodes[links[e]!]!
      const target = nodes[links[e + 1]!]!
      let dx = target.x! + target.vx! - source.x! - source.vx! || jiggle()
      let dy = target.y! + target.vy! - source.y! - source.vy! || jiggle()
      let l = Math.sqrt(dx * dx + dy * dy)
      l = ((l - linkDistance) / l) * alpha * linkStrength
      dx *= l
      dy *= l
      const ds = input.degree[source.i]!
      const dt = input.degree[target.i]!
      let b = ds / (ds + dt || 1)
      target.vx! -= dx * b
      target.vy! -= dy * b
      b = 1 - b
      source.vx! += dx * b
      source.vy! += dy * b
    }
  }
  // d3's jiggle, from its own source of randomness.
  let seed = 1
  const jiggle = () => ((seed = (1664525 * seed + 1013904223) % 4294967296) / 4294967296 - 0.5) * 1e-6
  // The anchors: a loosened node drawn back toward where it stood.
  const anchor = (alpha: number) => {
    for (const node of nodes) {
      const k = anchorK[node.i]!
      if (k === 0 || node.fx != null) continue
      node.vx = (node.vx ?? 0) + (anchorX[node.i]! - (node.x ?? 0)) * k * alpha
      node.vy = (node.vy ?? 0) + (anchorY[node.i]! - (node.y ?? 0)) * k * alpha
    }
  }
  const finish = input.collideOnly ?? 0
  // Today's forces, in today's order: d3's link force reads the velocities
  // the forces before it gave.
  const sim =
    finish > 0
      ? forceSimulation<Node>(nodes).stop().force('collide', forceCollide<Node>().radius(d => r[d.i]! + forces.collidePad).iterations(2)).alpha(1).alphaDecay(0)
      : forceSimulation<Node>(nodes)
          .stop()
          .force('link', linkForce)
          .force('charge', forceManyBody<Node>().strength(forces.charge).distanceMax(forces.distanceMax).theta(forces.theta ?? 0.9))
          .force('collide', forceCollide<Node>().radius(d => r[d.i]! + forces.collidePad))
          .force('anchor', anchor)
          .alpha(input.alpha)
          .alphaDecay(SETTLE_DECAY)
          .alphaMin(SETTLE_ALPHA_MIN)
  let ticks = 0
  const outX = new Float64Array(x)
  const outY = new Float64Array(y)
  return {
    x: outX,
    y: outY,
    tick() {
      if (finish > 0 ? ticks >= finish : sim.alpha() < sim.alphaMin()) return false
      sim.tick()
      ticks++
      for (const node of nodes) {
        outX[node.i] = node.x ?? 0
        outY[node.i] = node.y ?? 0
      }
      return finish > 0 ? ticks < finish : sim.alpha() >= sim.alphaMin()
    },
    progress() {
      if (finish > 0) return Math.min(1, ticks / finish)
      const from = Math.max(input.alpha, SETTLE_ALPHA_MIN)
      return Math.min(1, Math.max(0, Math.log(from / Math.max(sim.alpha(), SETTLE_ALPHA_MIN)) / Math.log(from / SETTLE_ALPHA_MIN || 1)))
    },
  }
}

/**
 * The nodes around `free` a settle holds still: every shown node within
 * `reach` of the box the free nodes stand in, and `linked` (the free nodes'
 * neighbours, which pull them from wherever they stand), the free ones
 * first. Scene indices; a scan of the scene, a few ms at a million.
 */
export function settleNodes(
  sceneX: ArrayLike<number>,
  sceneY: ArrayLike<number>,
  hidden: ArrayLike<number>,
  free: readonly number[],
  reach: number,
  linked: Iterable<number> = [],
): Int32Array {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const i of free) {
    x0 = Math.min(x0, sceneX[i]!)
    x1 = Math.max(x1, sceneX[i]!)
    y0 = Math.min(y0, sceneY[i]!)
    y1 = Math.max(y1, sceneY[i]!)
  }
  const out: number[] = [...free]
  if (!isFinite(x0)) return new Int32Array(out)
  const isFree = new Set(free)
  const held = new Set<number>()
  for (const i of linked) {
    if (hidden[i] !== 0 || isFree.has(i) || held.has(i)) continue
    held.add(i)
    out.push(i)
  }
  x0 -= reach
  y0 -= reach
  x1 += reach
  y1 += reach
  for (let i = 0; i < sceneX.length; i++) {
    if (hidden[i] !== 0 || isFree.has(i) || held.has(i)) continue
    const px = sceneX[i]!
    const py = sceneY[i]!
    if (px >= x0 && px <= x1 && py >= y0 && py <= y1) out.push(i)
  }
  return new Int32Array(out)
}

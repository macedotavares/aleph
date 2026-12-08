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
import { NODE_R_ORDINARY } from './graph-node-size.js'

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
  /**
   * Each node with its label as one box (EA14e, the local graph): its half
   * width, how far it reaches above the node's middle (the disc) and below
   * it (the disc, the gap, the label's lines). The settle keeps the boxes
   * apart as it runs, and once it has cooled parts what still overlaps, up
   * to `LABEL_PASSES` passes, so every label has its room.
   */
  boxes?: LabelBoxes
}

/** Nodes as boxes with their labels, in world units: see `SettleInput.boxes`. */
export interface LabelBoxes {
  half: Float64Array
  above: Float64Array
  below: Float64Array
}

/** The boxes' push, a share of their overlap, twice a tick, as d3's collision pushes. */
const BOX_STRENGTH = 0.7
const BOX_ITERATIONS = 2
/**
 * The most passes that part what overlaps once the settle has cooled, and
 * how many a tick, so they take a few frames: a star of 30 books packed
 * around their day takes about 250.
 */
export const LABEL_PASSES = 400
const PASSES_A_TICK = 8
/** Boxes this close count as apart, and a pass leaves this much between two it parts. */
export const BOX_EPSILON = 0.05
const BOX_CLEAR = 0.2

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
  if ((input.collideOnly ?? 0) > 0) return collideFinish(input, Number(input.collideOnly))
  const { x, y, r, free, anchorX, anchorY, anchorK, links, forces } = input
  const n = x.length
  const nodes: Node[] = []
  for (let i = 0; i < n; i++) {
    const node: Node = { i, x: Number(x[i]), y: Number(y[i]) }
    if (free[i] === 0) {
      node.fx = Number(x[i])
      node.fy = Number(y[i])
    }
    nodes.push(node)
  }
  // d3's `forceLink`, its pull shared by the whole graph's degrees.
  const linkForce = (alpha: number) => {
    const { linkDistance, linkStrength } = forces
    for (let e = 0; e + 1 < links.length; e += 2) {
      const source = nodes[Number(links[e])]
      const target = nodes[Number(links[e + 1])]
      if (source === undefined || target === undefined) continue
      let dx = Number(target.x) + Number(target.vx) - Number(source.x) - Number(source.vx) || jiggle()
      let dy = Number(target.y) + Number(target.vy) - Number(source.y) - Number(source.vy) || jiggle()
      let l = Math.sqrt(dx * dx + dy * dy)
      l = ((l - linkDistance) / l) * alpha * linkStrength
      dx *= l
      dy *= l
      const ds = Number(input.degree[source.i])
      const dt = Number(input.degree[target.i])
      let b = ds / (ds + dt || 1)
      target.vx = Number(target.vx) - dx * b
      target.vy = Number(target.vy) - dy * b
      b = 1 - b
      source.vx = Number(source.vx) + dx * b
      source.vy = Number(source.vy) + dy * b
    }
  }
  // d3's jiggle, from its own source of randomness.
  let seed = 1
  const jiggle = () => ((seed = (1664525 * seed + 1013904223) % 4294967296) / 4294967296 - 0.5) * 1e-6
  // The anchors: a loosened node drawn back toward where it stood.
  const anchor = (alpha: number) => {
    for (const node of nodes) {
      const k = Number(anchorK[node.i])
      if (k === 0 || node.fx != null) continue
      node.vx = (node.vx ?? 0) + (Number(anchorX[node.i]) - (node.x ?? 0)) * k * alpha
      node.vy = (node.vy ?? 0) + (Number(anchorY[node.i]) - (node.y ?? 0)) * k * alpha
    }
  }
  // Today's forces, in today's order: d3's link force reads the velocities
  // the forces before it gave.
  const sim = forceSimulation<Node>(nodes)
    .stop()
    .force('link', linkForce)
    .force('charge', forceManyBody<Node>().strength(forces.charge).distanceMax(forces.distanceMax).theta(forces.theta ?? 0.9))
    .force('collide', forceCollide<Node>().radius(d => Number(r[d.i]) + forces.collidePad))
    .force('anchor', anchor)
    .alpha(input.alpha)
    .alphaDecay(SETTLE_DECAY)
    .alphaMin(SETTLE_ALPHA_MIN)
  const boxes = input.boxes
  if (boxes !== undefined) {
    sim.force('labels', () => {
      for (let k = 0; k < BOX_ITERATIONS; k++) partBoxes(nodes, boxes, BOX_STRENGTH, true, jiggle)
    })
  }
  const outX = new Float64Array(x)
  const outY = new Float64Array(y)
  // Once cooled, the passes that part what still overlaps (`boxes`).
  let passes = 0
  let parted = boxes === undefined
  const copyOut = () => {
    for (const node of nodes) {
      outX[node.i] = node.x ?? 0
      outY[node.i] = node.y ?? 0
    }
  }
  return {
    x: outX,
    y: outY,
    tick() {
      if (sim.alpha() >= sim.alphaMin()) {
        sim.tick()
        copyOut()
        return sim.alpha() >= sim.alphaMin() || !parted
      }
      if (parted || boxes === undefined) return false
      for (let k = 0; k < PASSES_A_TICK && !parted; k++) {
        passes++
        parted = !partBoxes(nodes, boxes, 1, false, jiggle) || passes >= LABEL_PASSES
      }
      copyOut()
      return !parted
    },
    progress() {
      const from = Math.max(input.alpha, SETTLE_ALPHA_MIN)
      return Math.min(1, Math.max(0, Math.log(from / Math.max(sim.alpha(), SETTLE_ALPHA_MIN)) / Math.log(from / SETTLE_ALPHA_MIN || 1)))
    },
  }
}

/**
 * Each pair of boxes that overlap pushed apart along the line between their
 * middles, by `share` of the move that parts them: through the velocities as the
 * settle runs (`moving`), d3's collision's way, or the places themselves once
 * it has cooled. A held node stays, and the other takes the whole push.
 * Says whether any pair overlapped. Every pair is read: a local graph's few
 * hundred nodes at most.
 */
function partBoxes(nodes: Node[], boxes: LabelBoxes, share: number, moving: boolean, jiggle: () => number): boolean {
  const { half, above, below } = boxes
  let any = false
  let a = 0
  for (const p of nodes) {
    a++
    const i = p.i
    for (let b = a, q = nodes[b]; q !== undefined; q = nodes[++b]) {
      // Read at each pair: an earlier pair may have pushed either.
      const xi = Number(p.x) + (moving ? Number(p.vx) : 0)
      const yi = Number(p.y) + (moving ? Number(p.vy) : 0)
      const j = q.i
      const xj = Number(q.x) + (moving ? Number(q.vx) : 0)
      const yj = Number(q.y) + (moving ? Number(q.vy) : 0)
      const ox = Number(half[i]) + Number(half[j]) - Math.abs(xi - xj)
      if (ox <= BOX_EPSILON) continue
      const oy = Math.min(yi + Number(below[i]), yj + Number(below[j])) - Math.max(yi - Number(above[i]), yj - Number(above[j]))
      if (oy <= BOX_EPSILON) continue
      any = true
      const pFixed = p.fx != null
      const qFixed = q.fx != null
      if (pFixed && qFixed) continue
      // The share each takes: half each, the whole for a free one beside a held one.
      const toP = pFixed ? 0 : qFixed ? 1 : 0.5
      const toQ = 1 - toP
      // Along the line between the boxes' middles, read in box sizes, the
      // shortest move along it that parts them: neighbours spread every way.
      // Pushed along the axis that parts them soonest, a wide label's box
      // went up or down nearly always, and a star of books stood as a column
      // twice as tall as wide (2026-11-13).
      const mi = yi + (Number(below[i]) - Number(above[i])) / 2
      const mj = yj + (Number(below[j]) - Number(above[j])) / 2
      const W = Number(half[i]) + Number(half[j])
      const H = (Number(above[i]) + Number(below[i]) + Number(above[j]) + Number(below[j])) / 2
      let cx = (xi - xj) / W
      const cy = (mi - mj) / H
      if (cx === 0 && cy === 0) cx = jiggle() || 1e-6
      const len = Math.hypot(cx, cy)
      const ux = (cx / len) * W
      const uy = (cy / len) * H
      const t = Math.min(
        ux === 0 ? Infinity : (W - Math.abs(xi - xj)) / Math.abs(ux),
        uy === 0 ? Infinity : (H - Math.abs(mi - mj)) / Math.abs(uy),
      )
      const clear = moving ? 0 : BOX_CLEAR
      const dx = ux * t * share + Math.sign(ux) * clear
      const dy = uy * t * share + Math.sign(uy) * clear
      if (moving) {
        p.vx = Number(p.vx) + dx * toP
        p.vy = Number(p.vy) + dy * toP
        q.vx = Number(q.vx) - dx * toQ
        q.vy = Number(q.vy) - dy * toQ
      } else {
        p.x = Number(p.x) + dx * toP
        p.y = Number(p.y) + dy * toP
        q.x = Number(q.x) - dx * toQ
        q.y = Number(q.y) - dy * toQ
      }
    }
  }
  return any
}

/** A node that touched none last tick and moves less than this a tick is asleep: only an awake node near it tests it. */
const SLEEP_EPS = 0.01

/**
 * The finish past the size today's forces run at (`collideOnly`): d3's
 * collision at strength 1, two iterations a tick, and d3's tick after it
 * (each velocity × 0.6, then added). Where d3 builds a quadtree of the
 * places at each iteration's start, this files them in a grid of cells
 * twice the largest radius: 0.35 µs a node a tick at 100,000 nodes, where
 * d3's quadtree took 3.9 (EA14d, part 6). The nodes take their turns in
 * d3's order, each pair once, the velocities read as they change; a pair's
 * push lands in the order its cells come, where d3's lands in the tree's,
 * so the places differ from d3's in the last digits, the collision the
 * same. A node asleep (`SLEEP_EPS`) takes no turn of its own; an awake node
 * near it tests it, so a pair is tested while either of its nodes moves.
 *
 * The cells keep the size the largest node had before hubs grew
 * (`NODE_R_ORDINARY`, 2026-11-15), and every node scans its radius and that
 * size around it: cells sized by a hub of 96px had each node test about
 * ten times the nodes. A node past that size is large, and is filed in
 * every cell its disc reaches past the ordinary size, so a node scanning
 * near it finds it there; a pair met in several of a scan's cells is
 * tested in the first.
 */
function collideFinish(input: SettleInput, ticks: number): Settle {
  const { free } = input
  const n = input.x.length
  const x = new Float64Array(input.x)
  const y = new Float64Array(input.y)
  const vx = new Float64Array(n)
  const vy = new Float64Array(n)
  const r = new Float64Array(n)
  let most = 0
  for (let i = 0; i < n; i++) {
    r[i] = Number(input.r[i]) + input.forces.collidePad
    if (Number(r[i]) > most) most = Number(r[i])
  }
  // The ordinary size, and how far each node's disc reaches past it (above).
  const ordinary = Math.min(most, NODE_R_ORDINARY + input.forces.collidePad)
  const past = new Float64Array(n)
  for (let i = 0; i < n; i++) past[i] = Math.max(0, Number(r[i]) - ordinary)
  // Each node's cells, columns and rows from and to.
  const colLo = new Int32Array(n)
  const colHi = new Int32Array(n)
  const rowLo = new Int32Array(n)
  const rowHi = new Int32Array(n)
  let items = new Int32Array(n)
  let start = new Int32Array(1)
  let fill = new Int32Array(1)
  const awake = new Uint8Array(n).fill(1)
  const touched = new Uint8Array(n)
  // d3's jiggle, from its own source of randomness.
  let seed = 1
  const jiggle = () => ((seed = (1664525 * seed + 1013904223) % 4294967296) / 4294967296 - 0.5) * 1e-6

  /** One of d3's iterations: the grid of the places now, then each awake node's turn. */
  function iteration() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < n; i++) {
      const px = Number(x[i]) + Number(vx[i])
      const py = Number(y[i]) + Number(vy[i])
      if (px < x0) x0 = px
      if (px > x1) x1 = px
      if (py < y0) y0 = py
      if (py > y1) y1 = py
    }
    // Cells twice the ordinary radius; a spread too wide for its nodes takes
    // larger cells, four a node at most.
    let side = 2 * ordinary
    let cols = Math.floor((x1 - x0) / side) + 1
    let rows = Math.floor((y1 - y0) / side) + 1
    while (cols * rows > 4 * n + 64) {
      side *= 2
      cols = Math.floor((x1 - x0) / side) + 1
      rows = Math.floor((y1 - y0) / side) + 1
    }
    const cells = cols * rows
    if (start.length < cells + 1) {
      start = new Int32Array(cells + 1)
      fill = new Int32Array(cells)
    } else start.fill(0, 0, cells + 1)
    let filed = 0
    for (let i = 0; i < n; i++) {
      const px = Number(x[i]) + Number(vx[i])
      const py = Number(y[i]) + Number(vy[i])
      const e = Number(past[i])
      const cl = Math.max(0, Math.floor((px - e - x0) / side))
      const ch = Math.min(cols - 1, Math.floor((px + e - x0) / side))
      const rl = Math.max(0, Math.floor((py - e - y0) / side))
      const rh = Math.min(rows - 1, Math.floor((py + e - y0) / side))
      colLo[i] = cl
      colHi[i] = ch
      rowLo[i] = rl
      rowHi[i] = rh
      for (let row = rl; row <= rh; row++) for (let col = cl; col <= ch; col++) start[row * cols + col + 1] = Number(start[row * cols + col + 1]) + 1
      filed += (ch - cl + 1) * (rh - rl + 1)
    }
    for (let c = 0; c < cells; c++) start[c + 1] = Number(start[c + 1]) + Number(start[c])
    fill.set(start.subarray(0, cells))
    if (items.length < filed) items = new Int32Array(filed)
    for (let i = 0; i < n; i++) {
      for (let row = Number(rowLo[i]); row <= Number(rowHi[i]); row++) {
        for (let col = Number(colLo[i]); col <= (colHi[i] ?? 0); col++) {
          const at = row * cols + col
          items[Number(fill[at])] = i
          fill[at] = Number(fill[at]) + 1
        }
      }
    }
    for (let i = 0; i < n; i++) {
      if (awake[i] === 0) continue
      const ri = Number(r[i])
      const ri2 = ri * ri
      const xi = Number(x[i]) + Number(vx[i])
      const yi = Number(y[i]) + Number(vy[i])
      const reach = ri + ordinary
      const c0 = Math.max(0, Math.floor((xi - reach - x0) / side))
      const c1 = Math.min(cols - 1, Math.floor((xi + reach - x0) / side))
      const r0 = Math.max(0, Math.floor((yi - reach - y0) / side))
      const r1 = Math.min(rows - 1, Math.floor((yi + reach - y0) / side))
      for (let row = r0; row <= r1; row++) {
        for (let col = c0; col <= c1; col++) {
          const cell = row * cols + col
          for (let s = Number(start[cell]), e = Number(start[cell + 1]); s < e; s++) {
            const j = Number(items[s])
            // Each pair once: from the lower of two awake nodes, from the
            // awake one of an awake and an asleep; a large node met in
            // several of the scan's cells, in the first.
            if (j === i || (j < i && awake[j] !== 0)) continue
            if (Number(past[j]) > 0 && (col !== Math.max(c0, Number(colLo[j])) || row !== Math.max(r0, Number(rowLo[j])))) continue
            let dx = xi - Number(x[j]) - Number(vx[j])
            let dy = yi - Number(y[j]) - Number(vy[j])
            let l = dx * dx + dy * dy
            const rj = Number(r[j])
            let rr = ri + rj
            if (l >= rr * rr) continue
            if (dx === 0) { dx = jiggle(); l += dx * dx }
            if (dy === 0) { dy = jiggle(); l += dy * dy }
            l = Math.sqrt(l)
            l = (rr - l) / l
            dx *= l
            dy *= l
            const rj2 = rj * rj
            rr = rj2 / (ri2 + rj2)
            vx[i] = Number(vx[i]) + dx * rr
            vy[i] = Number(vy[i]) + dy * rr
            rr = 1 - rr
            vx[j] = Number(vx[j]) - dx * rr
            vy[j] = Number(vy[j]) - dy * rr
            touched[i] = 1
            touched[j] = 1
          }
        }
      }
    }
  }

  let done = 0
  return {
    x,
    y,
    tick() {
      if (done >= ticks) return false
      touched.fill(0)
      iteration()
      iteration()
      for (let i = 0; i < n; i++) {
        if (free[i] === 0) {
          x[i] = Number(input.x[i])
          y[i] = Number(input.y[i])
          vx[i] = 0
          vy[i] = 0
          awake[i] = Number(touched[i])
          continue
        }
        vx[i] = Number(vx[i]) * 0.6
        vy[i] = Number(vy[i]) * 0.6
        x[i] = Number(x[i]) + Number(vx[i])
        y[i] = Number(y[i]) + Number(vy[i])
        awake[i] = touched[i] !== 0 || Math.abs(Number(vx[i])) + Math.abs(Number(vy[i])) > SLEEP_EPS ? 1 : 0
      }
      done++
      return done < ticks
    },
    progress() {
      return Math.min(1, done / ticks)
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
    x0 = Math.min(x0, Number(sceneX[i]))
    x1 = Math.max(x1, Number(sceneX[i]))
    y0 = Math.min(y0, Number(sceneY[i]))
    y1 = Math.max(y1, Number(sceneY[i]))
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
    const px = Number(sceneX[i])
    const py = Number(sceneY[i])
    if (px >= x0 && px <= x1 && py >= y0 && py <= y1) out.push(i)
  }
  return new Int32Array(out)
}

// EA14d, part 1d: cosmos.gl's forces tuned to measures (your answer of
// 2026-11-11). Today's layout (d3-force, today's forces and seeding) and the
// app's layout on the GPU (src/lib/graph-layout.ts, `--forces` over the
// app's own) each lay evalspace's graph out as the app does: a first layout
// with the tags hidden, then a reflow with them shown. Each is measured
// (layout-measures.ts) in the world, with the nodes' own radii.
import { forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force'
import { GraphLayer } from '../../../src/lib/graph-gl.js'
import { GpuLayout, type LayoutForces } from '../../../src/lib/graph-layout.js'
import { ColorChannels } from '../../../src/lib/graph-paints.js'
import { DPR, H, W, frame, log, radius, result, type Graph } from './common.js'
import { sceneOf } from './app-draw.js'
import { measure, type Shown } from './layout-measures.js'

/** The app's forces at today's tuning (GraphView, cosmosForces). */
const APP: LayoutForces = {
  linkDistance: 70, linkSpring: 1, repulsion: 1, gravity: 0.1, centre: 0,
  friction: 0.85, decay: 300, collision: 1, padding: 3,
}
const REFLOW_DECAY = 200

function shownFor(g: Graph, tags: boolean): Shown {
  const node = new Uint8Array(g.n)
  for (let i = 0; i < g.n; i++) node[i] = tags || g.kind[i] === 0 ? 1 : 0
  const links: number[] = []
  for (let e = 0; e < g.m; e++) {
    const a = g.edges[2 * e]!, b = g.edges[2 * e + 1]!
    if (node[a] && node[b] && a !== b) links.push(a, b)
  }
  return { node, links: Int32Array.from(links) }
}

/** Today's seeding: a box 0.6 of the view, by a hash of the id (here, the index). */
const SEED = Number(new URLSearchParams(location.search).get('seed') ?? 11)

function todaysSeed(g: Graph): { x: Float64Array; y: Float64Array } {
  const w = 1220, h = 900
  const x = new Float64Array(g.n), y = new Float64Array(g.n)
  let s = SEED
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < g.n; i++) {
    x[i] = w / 2 + (rand() - 0.5) * w * 0.6
    y[i] = h / 2 + (rand() - 0.5) * h * 0.6
  }
  return { x, y }
}

/** The app's seeding since EA14d: a disc sized to the graph. */
function appSeed(g: Graph): { x: Float64Array; y: Float64Array } {
  const x = new Float64Array(g.n), y = new Float64Array(g.n)
  let s = SEED
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const R = Math.max(200, Math.sqrt(g.n) * 18)
  for (let i = 0; i < g.n; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * R
    x[i] = Math.cos(a) * r
    y[i] = Math.sin(a) * r
  }
  return { x, y }
}

/** Today's layout: d3-force with today's forces, every shown node free, the hidden held. */
function todaysRun(g: Graph, x: Float64Array, y: Float64Array, shown: Shown, alpha: number): void {
  type N = SimulationNodeDatum & { i: number }
  const nodes: N[] = []
  for (let i = 0; i < g.n; i++) nodes.push(shown.node[i] ? { i, x: x[i], y: y[i] } : { i, x: x[i], y: y[i], fx: x[i], fy: y[i] })
  const links: Array<{ source: number; target: number }> = []
  for (let e = 0; e < shown.links.length; e += 2) links.push({ source: shown.links[e]!, target: shown.links[e + 1]! })
  const sim = forceSimulation(nodes)
    .stop()
    .force('link', forceLink(links).distance(70).strength(0.4))
    .force('charge', forceManyBody<N>().strength(d => (shown.node[d.i] ? -30 * 7.3 : 0)).distanceMax(400))
    .force('collide', forceCollide<N>().radius(d => (shown.node[d.i] ? radius(g, d.i) + 3 : 0)))
    .alpha(alpha)
    .alphaDecay(0.06)
    .alphaMin(0.01)
  while (sim.alpha() >= sim.alphaMin()) sim.tick()
  for (const d of nodes) {
    x[d.i] = d.x!
    y[d.i] = d.y!
  }
}

/** A run's finish: d3-force's collision alone, `ticks` of it, on the shown nodes. */
function collideFinish(g: Graph, x: Float64Array, y: Float64Array, shown: Shown, ticks: number, pad: number, mode = 'collide'): number {
  type N = SimulationNodeDatum & { i: number }
  const nodes: N[] = []
  const at = new Map<number, number>()
  for (let i = 0; i < g.n; i++) if (shown.node[i]) { at.set(i, nodes.length); nodes.push({ i, x: x[i], y: y[i] }) }
  const t0 = performance.now()
  const sim = forceSimulation(nodes).stop().force('collide', forceCollide<N>().radius(d => radius(g, d.i) + pad).iterations(2)).alpha(1).alphaDecay(0)
  if (mode === 'both') {
    const links: Array<{ source: number; target: number }> = []
    for (let e = 0; e < shown.links.length; e += 2) links.push({ source: at.get(shown.links[e]!)!, target: at.get(shown.links[e + 1]!)! })
    sim.force('link', forceLink(links).distance(70).strength(Number(new URLSearchParams(location.search).get('linkStrength') ?? 0.4)))
  }
  if (mode === 'today') {
    const links: Array<{ source: number; target: number }> = []
    for (let e = 0; e < shown.links.length; e += 2) links.push({ source: at.get(shown.links[e]!)!, target: at.get(shown.links[e + 1]!)! })
    sim.force('link', forceLink(links).distance(70).strength(0.4))
      .force('charge', forceManyBody().strength(-30 * 7.3).distanceMax(400))
      .force('collide', forceCollide<N>().radius(d => radius(g, d.i) + 3))
      .alpha(Number(new URLSearchParams(location.search).get('todayAlpha') ?? 0.3)).alphaDecay(Number(new URLSearchParams(location.search).get('todayDecay') ?? 0.06)).alphaMin(0.01)
    while (sim.alpha() >= sim.alphaMin()) sim.tick()
    sim.force('link', null).force('charge', null)
  }
  if (mode === 'link') {
    const links: Array<{ source: number; target: number }> = []
    for (let e = 0; e < shown.links.length; e += 2) links.push({ source: at.get(shown.links[e]!)!, target: at.get(shown.links[e + 1]!)! })
    sim.force('link', forceLink(links).distance(70).strength(0.4)).alpha(0.3).alphaDecay(0.06).alphaMin(0.01)
    while (sim.alpha() >= sim.alphaMin()) sim.tick()
  }
  for (let t = 0; t < (mode === 'link' || mode === 'today' ? 0 : ticks); t++) sim.tick()
  // `then`: the collision alone after, to part what the springs pulled together.
  const then = Number(new URLSearchParams(location.search).get('then') ?? 0)
  if (then > 0) {
    sim.force('link', null)
    for (let t = 0; t < then; t++) sim.tick()
  }
  for (const d of nodes) { x[d.i] = d.x!; y[d.i] = d.y! }
  return Math.round(performance.now() - t0)
}

/** The app's layout on the GPU: a run to its end, as GraphView's `wholeRun` makes it. */
async function appRun(layout: GpuLayout, g: Graph, scene: ReturnType<typeof sceneOf>, shown: Shown, forces: LayoutForces, alpha: number): Promise<number> {
  const nodes: number[] = []
  for (let i = 0; i < g.n; i++) if (shown.node[i]) nodes.push(i)
  const at = new Int32Array(g.n).fill(-1)
  nodes.forEach((i, k) => { at[i] = k })
  const links: number[] = []
  for (let e = 0; e < shown.links.length; e += 2) links.push(at[shown.links[e]!]!, at[shown.links[e + 1]!]!)
  let ended = false
  layout.onEnd = () => { ended = true }
  const steps0 = layout.steps
  layout.start({
    nodes: Int32Array.from(nodes), links: Float32Array.from(links), pinned: new Uint8Array(nodes.length),
    radii: Float32Array.from(nodes, i => radius(g, i)), alpha, forces,
  })
  for (let f = 0; f < 60 * 120 && !ended; f++) {
    layout.frame(performance.now())
    await frame()
  }
  return layout.steps - steps0
}

export async function appTune(g: Graph, size: string): Promise<void> {
  const q = new URLSearchParams(location.search)
  const forces: LayoutForces = { ...APP, ...(JSON.parse(q.get('forces') ?? '{}') as Partial<LayoutForces>) }
  const reflowDecay = Number(q.get('reflowDecay') ?? REFLOW_DECAY)
  const hidden = shownFor(g, false)
  const all = shownFor(g, true)
  const out: Record<string, unknown> = { forces, reflowDecay }

  if (!q.get('skipToday')) {
    const t = todaysSeed(g)
    todaysRun(g, t.x, t.y, hidden, 1)
    out['today/first'] = measure(g, t.x, t.y, hidden)
    todaysRun(g, t.x, t.y, all, 0.6)
    out['today/tags'] = measure(g, t.x, t.y, all)
  }

  const seed = appSeed(g)
  const pos = new Float32Array(2 * g.n)
  for (let i = 0; i < g.n; i++) { pos[2 * i] = seed.x[i]!; pos[2 * i + 1] = seed.y[i]! }
  const scene = sceneOf(g, pos)
  const canvas = document.createElement('canvas')
  canvas.width = W * DPR
  canvas.height = H * DPR
  document.body.appendChild(canvas)
  const layer = new GraphLayer(canvas, scene, new ColorChannels())
  const layout = new GpuLayout(canvas.getContext('webgl2')!, layer, scene)
  const firstSteps = await appRun(layout, g, scene, hidden, forces, 1)
  out['app/first'] = { ...measure(g, scene.x, scene.y, hidden), steps: firstSteps }
  const finish = Number(q.get('finish') ?? 0)
  if (finish > 0) {
    const ms = collideFinish(g, scene.x, scene.y, hidden, finish, Number(q.get('pad') ?? 3), q.get('mode') ?? 'collide')
    out['app/first+finish'] = { ...measure(g, scene.x, scene.y, hidden), ms }
    layer.placesChanged()
  }
  const reflowSteps = await appRun(layout, g, scene, all, { ...forces, decay: reflowDecay }, 0.6)
  out['app/tags'] = { ...measure(g, scene.x, scene.y, all), steps: reflowSteps }
  if (finish > 0) {
    const ms = collideFinish(g, scene.x, scene.y, all, finish, Number(q.get('pad') ?? 3), q.get('mode') ?? 'collide')
    out['app/tags+finish'] = { ...measure(g, scene.x, scene.y, all), ms }
  }
  for (const [k, v] of Object.entries(out)) log(`tune ${size} ${k} ${JSON.stringify(v)}`)
  result(out)
  layout.dispose()
  layer.dispose()
}

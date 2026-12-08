// EA14d, part 4: the first layout in levels. The app's layout on the GPU
// (src/lib/graph-layout.ts) lays a graph out from the seed as the app does,
// with the tags hidden: `--mode=whole` as one run of every shown node (the
// first layout before part 4), `--mode=levels` in levels
// (src/lib/graph-levels.ts). Each then takes the app's finish, timed on this
// thread. Reported: when the shape shows (the first level's end), when the
// runs end, the finish, the long tasks and the frames, and the layout's
// measures (layout-measures.ts, sampled past 20,000 nodes).
import { GraphLayer } from '../../../src/lib/graph-gl.js'
import { GpuLayout, type LayoutForces } from '../../../src/lib/graph-layout.js'
import { layoutLevels, placeLevel } from '../../../src/lib/graph-levels.js'
import { settle } from '../../../src/lib/graph-settle.js'
import { paintOverlay } from '../../../src/lib/graph-canvas.js'
import { ColorChannels } from '../../../src/lib/graph-paints.js'
declare const require: (m: string) => any
const { ipcRenderer } = require('electron')
import { DPR, H, W, fit, frame, log, png, radius, result, saveLayout, seedPositions, stats, type Graph } from './common.js'
import { PAINTS, sceneOf } from './app-draw.js'
import { measure, type Shown } from './layout-measures.js'

/** GraphView's `cosmosForces` at the default tuning. */
const FORCES: LayoutForces = {
  linkDistance: 70, linkSpring: 1, repulsion: 32, gravity: 0.1, centre: 0,
  friction: 0.85, decay: 300, collision: 1, padding: 3, linkVariation: [1, 1],
}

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

/** Each node's neighbours, once each per link, as the shape holds them. */
function adjacency(g: Graph): { first: Int32Array; nb: Int32Array } {
  const first = new Int32Array(g.n + 1)
  for (let e = 0; e < g.m; e++) {
    const a = g.edges[2 * e]!, b = g.edges[2 * e + 1]!
    if (a === b) continue
    first[a + 1] = (first[a + 1] ?? 0) + 1
    first[b + 1] = (first[b + 1] ?? 0) + 1
  }
  for (let i = 0; i < g.n; i++) first[i + 1] = (first[i + 1] ?? 0) + (first[i] ?? 0)
  const nb = new Int32Array(first[g.n]!)
  const at = first.slice(0, g.n)
  for (let e = 0; e < g.m; e++) {
    const a = g.edges[2 * e]!, b = g.edges[2 * e + 1]!
    if (a === b) continue
    nb[at[a]!++] = b
    nb[at[b]!++] = a
  }
  return { first, nb }
}

function hash(i: number): number {
  let h = (i ^ 0x9e3779b9) >>> 0
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

export async function appLevels(g: Graph, size: string): Promise<void> {
  const q = new URLSearchParams(location.search)
  const mode = q.get('mode') ?? 'levels'
  const tags = q.get('tags') === '1'
  const levelAlpha = Number(q.get('levelAlpha') ?? 0.5)
  const levelDecay = Number(q.get('levelDecay') ?? 100)
  const first = Number(q.get('first') ?? 2000)
  const ratio = Number(q.get('ratio') ?? 8)
  const finishTicks = Number(q.get('finish') ?? 100)
  const sample = Number(q.get('sample') ?? 400)
  const shown = shownFor(g, tags)
  const { first: firstNb, nb } = adjacency(g)
  const seed = seedPositions(g)
  const scene = sceneOf(g, seed)
  for (let i = 0; i < g.n; i++) scene.hidden[i] = shown.node[i] ? 0 : 1
  const make = () => {
    const c = document.createElement('canvas')
    c.width = W * DPR
    c.height = H * DPR
    c.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px`
    document.body.appendChild(c)
    return c
  }
  // `--profile=<file> --profileAt=start`: the drawing's making and first frames profiled.
  if (q.get('profile') !== null && q.get('profileAt') === 'start') {
    ipcRenderer.send('profile-start')
    await new Promise(r => setTimeout(r, 300))
    setTimeout(() => ipcRenderer.send('profile-stop'), Number(q.get('profileMs') ?? 3000))
  }
  const glc = make()
  const over = make()
  const channels = new ColorChannels()
  const layer = new GraphLayer(glc, scene, channels)
  const layout = new GpuLayout(glc.getContext('webgl2')!, layer, scene)
  const ctx = over.getContext('2d')!
  const view = { width: W, height: H, dpr: DPR }
  // The drawn nodes' places, a sample of 20,000 at most, for the camera's fit.
  const posNow = () => {
    const step = Math.max(1, Math.floor(g.n / 20_000))
    const p: number[] = []
    for (let i = 0; i < g.n; i += step) if (scene.hidden[i] === 0) p.push(scene.x[i]!, scene.y[i]!)
    return Float32Array.from(p)
  }

  // The load's time on this thread: cosmos.gl's data built as a run starts.
  const inner = layout as unknown as { load(sim: unknown, run: unknown): void }
  const load = inner.load.bind(layout)
  const loads: number[] = []
  const linkMs: number[] = []
  const slowParts: string[] = []
  // A read-back landing in the scene.
  const innerLand = layout as unknown as { land(out: Float32Array, run: unknown): void }
  const land = innerLand.land.bind(layout)
  innerLand.land = (o, r) => { const t = performance.now(); land(o, r); const ms = performance.now() - t; if (ms > 40) slowParts.push(`land ${Math.round(ms)}`) }
  const loadParts: Array<Record<string, number>> = []
  inner.load = (sim, run) => {
    const parts: Record<string, number> = {}
    const o = sim as Record<string, (...a: unknown[]) => unknown>
    const kept: Array<[string, (...a: unknown[]) => unknown]> = []
    for (const name of ['setConfig', 'setPointPositions', 'setPointSizes', 'setLinks', 'setPinnedPoints', 'applyData', 'start']) {
      const f = o[name]!
      kept.push([name, f])
      o[name] = (...a: unknown[]) => { const t = performance.now(); const r = f.apply(sim, a); parts[name] = Math.round(performance.now() - t); return r }
    }
    // cosmos.gl's inner pieces, timed: the data's own steps and each force's.
    const restore: Array<() => void> = []
    const timeAll = (obj: Record<string, unknown> | undefined, label: string, names?: string[]) => {
      if (!obj) return
      const proto = Object.getPrototypeOf(obj) as Record<string, unknown>
      for (const name of names ?? Object.getOwnPropertyNames(proto)) {
        const f = proto[name]
        if (typeof f !== 'function' || name === 'constructor') continue
        const own = Object.prototype.hasOwnProperty.call(obj, name)
        const before = (obj as Record<string, unknown>)[name]
        ;(obj as Record<string, unknown>)[name] = (...a: unknown[]) => {
          const t = performance.now()
          const r = (f as (...a: unknown[]) => unknown).apply(obj, a)
          const ms = performance.now() - t
          if (ms >= 1) parts[`${label}.${name}`] = Math.round((parts[`${label}.${name}`] ?? 0) + ms)
          return r
        }
        restore.push(() => { if (own) (obj as Record<string, unknown>)[name] = before; else delete (obj as Record<string, unknown>)[name] })
      }
    }
    const so = sim as Record<string, Record<string, unknown>>
    timeAll(so['data'], 'data', ['update', '_groupLinksByPoint', '_calculateDegrees', 'updateLinks', 'updateLinkColor', 'updateLinkWidth', 'updateArrows', 'updateLinkStyles', 'updateLinkStrength', 'updatePoints', 'updatePointColor', 'updatePointSize', 'updatePointShape', 'updateClusters'])
    timeAll(so['forceLinkIncoming'], 'linkIn', ['create', 'initPrograms'])
    timeAll(so['forceLinkOutgoing'], 'linkOut', ['create', 'initPrograms'])
    timeAll(so['forceManyBody'], 'manyBody', ['create', 'initPrograms'])
    timeAll(so['points'], 'points', ['updatePositions', 'updateSize', 'initPrograms'])
    timeAll(so as unknown as Record<string, unknown>, 'sim', ['updateTextureSizes', 'applyDataUpdates', 'initPrograms'])
    const t = performance.now()
    load(sim, run)
    loads.push(Math.round(performance.now() - t))
    for (const r of restore) r()
    for (const [name, f] of kept) o[name] = f
    loadParts.push(parts)
  }

  // `--why=1`: each method of the drawing and the layout timed, the calls of
  // 20 ms or more kept with when they began (from the first frame).
  const why: Array<[number, string, number]> = []
  let whyT0 = 0
  if (q.get('why')) {
    for (const [obj, label] of [[layer, 'layer'], [layout, 'layout']] as Array<[object, string]>) {
      const proto = Object.getPrototypeOf(obj) as Record<string, unknown>
      for (const name of Object.getOwnPropertyNames(proto)) {
        const desc = Object.getOwnPropertyDescriptor(proto, name)
        if (!desc || typeof desc.value !== 'function' || name === 'constructor') continue
        const f = desc.value as (...a: unknown[]) => unknown
        ;(obj as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
          const t = performance.now()
          const r = f.apply(this, a)
          const ms = performance.now() - t
          if (ms >= 20) why.push([Math.round(t - whyT0), `${label}.${name}`, Math.round(ms)])
          return r
        }
      }
    }
  }
  const long: number[] = []
  // Each long task's start, from the first frame, and its length.
  const longAt: Array<[number, number]> = []
  const obs = new PerformanceObserver(list => { for (const e of list.getEntries()) { long.push(Math.round(e.duration)); longAt.push([Math.round(e.startTime), Math.round(e.duration)]) } })
  obs.observe({ type: 'longtask', buffered: false })
  const gaps: number[] = []
  let last = await frame()
  const t0 = last
  whyT0 = t0
  let cam = fit(posNow())

  /** A run to its end over `nodes` (scene indices), the frames drawn. */
  const run = async (nodes: Int32Array, alpha: number, decay: number): Promise<{ ms: number; steps: number }> => {
    const at = new Int32Array(g.n).fill(-1)
    nodes.forEach((i, k) => { at[i] = k })
    const tl = performance.now()
    const all = new Float32Array(shown.links.length)
    let c = 0
    for (let e = 0; e < shown.links.length; e += 2) {
      const a = at[shown.links[e]!]!, b = at[shown.links[e + 1]!]!
      if (a >= 0 && b >= 0) { all[c++] = a; all[c++] = b }
    }
    const links = all.subarray(0, c)
    linkMs.push(Math.round(performance.now() - tl))
    let ended = false
    layout.onEnd = () => { ended = true }
    const steps0 = layout.steps
    const start = performance.now()
    layout.start({
      nodes, links, pinned: new Uint8Array(nodes.length),
      radii: Float32Array.from(nodes, i => radius(g, i)), alpha, forces: { ...FORCES, decay },
    })
    let f = 0
    while (!ended) {
      const a = performance.now()
      layout.frame(a)
      const b = performance.now()
      if (f++ % 30 === 0) cam = fit(posNow())
      const c2 = performance.now()
      layer.draw(cam, view, PAINTS)
      const d = performance.now()
      if (b - a > 40) slowParts.push(`L${nodes.length} frame ${Math.round(b - a)}`)
      if (c2 - b > 40) slowParts.push(`L${nodes.length} fit ${Math.round(c2 - b)}`)
      if (d - c2 > 40) slowParts.push(`L${nodes.length} draw ${Math.round(d - c2)}`)
      const t = await frame()
      gaps.push(t - last)
      last = t
    }
    // `--readcheck=1`: the scene's places, as the run's last read left them,
    // against cosmos.gl's own read of its places, mapped to the world.
    if (q.get('readcheck')) {
      const inner = layout as unknown as { sim: { getPointPositionsArray(): Float32Array }; map: { scale: number; side: number; cx: number; cy: number } }
      const out = inner.sim.getPointPositionsArray()
      const { scale, side, cx, cy } = inner.map
      let most = 0
      nodes.forEach((i, k) => {
        most = Math.max(most, Math.abs((out[2 * k]! - side / 2) / scale + cx - scene.x[i]!), Math.abs((out[2 * k + 1]! - side / 2) / scale + cy - scene.y[i]!))
      })
      readApart.push(Math.round(most * 1e4) / 1e4)
    }
    return { ms: Math.round(performance.now() - start), steps: layout.steps - steps0 }
  }
  const readApart: number[] = []

  const out: Record<string, unknown> = { mode, tags, n: shown.links.length / 2 }
  const runs: Array<Record<string, unknown>> = []
  let shapeAt = 0
  if (mode === 'whole') {
    const nodes: number[] = []
    for (let i = 0; i < g.n; i++) if (shown.node[i]) nodes.push(i)
    const r = await run(Int32Array.from(nodes), 1, 300)
    runs.push({ nodes: nodes.length, ...r })
    shapeAt = Math.round(performance.now() - t0)
  } else {
    const t = performance.now()
    const levels = layoutLevels(shown.node, firstNb, nb, first, ratio)
    out['order'] = Math.round(performance.now() - t)
    out['ends'] = levels.ends
    let from = 0
    for (let k = 0; k < levels.ends.length; k++) {
      const to = levels.ends[k]!
      const tp = performance.now()
      placeLevel(levels, from, to, firstNb, nb, scene.x, scene.y, FORCES.linkDistance / 2, hash)
      const placeMs = Math.round(performance.now() - tp)
      // Nodes not in the level yet are out of the drawing and the run.
      for (let i = 0; i < g.n; i++) scene.hidden[i] = shown.node[i] && levels.rank[i]! < to ? 0 : 1
      layer.placesChanged()
      cam = fit(posNow())
      // `--profile=<file>`: the last level's run, its first `--profileMs`, profiled.
      const profiling = q.get('profile') !== null && q.get('profileAt') !== 'start' && k === levels.ends.length - 1
      if (profiling) {
        ipcRenderer.send('profile-start')
        setTimeout(() => ipcRenderer.send('profile-stop'), Number(q.get('profileMs') ?? 20_000))
      }
      const r = await run(levels.order.slice(0, to), k === 0 ? 1 : levelAlpha, k === 0 ? 300 : levelDecay)
      runs.push({ nodes: to, placeMs, ...r, at: Math.round(performance.now() - t0) })
      if (k === 0) shapeAt = Math.round(performance.now() - t0)
      from = to
    }
  }
  const runsEnd = Math.round(performance.now() - t0)
  // Where the nodes outside the first component stand, from the first's middle.
  if (q.get('where')) {
    const lv = layoutLevels(shown.node, firstNb, nb, first, ratio)
    const comp = new Int32Array(g.n).fill(-1)
    let c = -1
    for (const i of lv.order) { if (lv.parent[i]! < 0) c++; comp[i] = c }
    let gx = 0, gy = 0, gn = 0
    for (const i of lv.order) if (comp[i] === 0) { gx += scene.x[i]!; gy += scene.y[i]!; gn++ }
    gx /= gn; gy /= gn
    let gr = 0
    for (const i of lv.order) if (comp[i] === 0) gr = Math.max(gr, Math.hypot(scene.x[i]! - gx, scene.y[i]! - gy))
    const bins = new Array(8).fill(0), rbins = new Array(8).fill(0)
    for (const i of lv.order) {
      if (comp[i]! <= 0) continue
      const a = Math.atan2(scene.y[i]! - gy, scene.x[i]! - gx)
      bins[Math.floor(((a + Math.PI) / (2 * Math.PI)) * 8) % 8]++
      rbins[Math.min(7, Math.floor(Math.hypot(scene.x[i]! - gx, scene.y[i]! - gy) / gr * 2))]++
    }
    out['where'] = { firstComponent: gn, reach: Math.round(gr), others: lv.order.length - gn, byAngle: bins, byReachHalves: rbins }
  }
  obs.disconnect()
  out['runs'] = runs
  if (readApart.length > 0) out['readApart'] = readApart
  out['loads'] = loads
  out['loadParts'] = loadParts
  out['linkMs'] = linkMs
  out['slowParts'] = slowParts.slice(0, 60)
  out['shapeAt'] = shapeAt
  out['runsEnd'] = runsEnd
  out['gaps'] = stats(gaps)
  out['slow'] = gaps.filter(x => x > 34).length
  out['long'] = long.length
  out['longMost'] = Math.max(0, ...long)
  out['longAt'] = longAt.filter(([, d]) => d >= 100).map(([at, d]) => [at - Math.round(t0), d])
  if (why.length > 0) out['why'] = why.slice(0, 120)
  // `--measures=0` leaves them out: their maps would hold the memory's peak.
  const measures = q.get('measures') !== '0'
  if (measures) out['beforeFinish'] = measure(g, scene.x, scene.y, shown, sample)
  // `--save=<name>`: the places before the finish, for layouts/ (the finish's bench).
  const save = q.get('save')
  if (save) {
    const pos = new Float32Array(2 * g.n)
    for (let i = 0; i < g.n; i++) { pos[2 * i] = scene.x[i]!; pos[2 * i + 1] = scene.y[i]! }
    saveLayout(save, pos)
  }

  // The app's finish (GraphView's `finishWhole`): past 50,000 nodes the
  // collision alone, `finish` ticks.
  if (finishTicks > 0) {
    const nodes: number[] = []
    for (let i = 0; i < g.n; i++) if (shown.node[i]) nodes.push(i)
    const count = nodes.length
    const x = Float64Array.from(nodes, i => scene.x[i]!)
    const y = Float64Array.from(nodes, i => scene.y[i]!)
    const tf = performance.now()
    const s = settle({
      x, y, r: Float64Array.from(nodes, i => radius(g, i)), free: new Uint8Array(count).fill(1),
      anchorX: x, anchorY: y, anchorK: new Float64Array(count), links: new Int32Array(0), degree: new Int32Array(count),
      forces: { linkDistance: 70, linkStrength: 0.4, charge: -30 * 7.3, distanceMax: 400, collidePad: 1 },
      alpha: 1, collideOnly: finishTicks,
    })
    let ticks = 0
    while (s.tick()) ticks++
    out['finish'] = { ticks, ms: Math.round(performance.now() - tf) }
    nodes.forEach((i, k) => { scene.x[i] = s.x[k]!; scene.y[i] = s.y[k]! })
    if (measures) out['afterFinish'] = measure(g, scene.x, scene.y, shown, sample)
  }
  for (const [k, v] of Object.entries(out)) log(`levels ${size} ${k} ${JSON.stringify(v)}`)

  for (let i = 0; i < g.n; i++) scene.hidden[i] = shown.node[i] ? 0 : 1
  layer.placesChanged()
  const base = fit(posNow())
  layer.draw(base, view, PAINTS)
  paintOverlay(ctx, scene, base, view, { paints: PAINTS, channels })
  const c = document.createElement('canvas')
  c.width = W * DPR
  c.height = H * DPR
  const pc = c.getContext('2d')!
  pc.fillStyle = PAINTS.surface
  pc.fillRect(0, 0, c.width, c.height)
  pc.drawImage(glc, 0, 0)
  pc.drawImage(over, 0, 0)
  png(`levels-${size}-${mode}${tags ? '-tags' : ''}.png`, c)
  result(out)
  layout.dispose()
  layer.dispose()
}

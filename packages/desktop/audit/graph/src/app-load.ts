// EA14d, part 4b: a run's load on the window's thread. cosmos.gl's data
// built and sent to the GPU as cosmos.gl's own `applyData` does it, each
// part timed, and within them the GL calls that hand data to the GPU, so
// what's left is the CPU's own work. `--tags=1` gives the run the tag edges;
// `--repeat` loads it again on the same simulation, as a second run of the
// same size does. `--prepared=1` times the patch's `loadPrepared` instead,
// its data built here (`buildLoad`, which the app builds on a thread): each
// piece's time, the longest named.
//
// `--check=<steps>`: from the same places and the same random numbers, a
// prepared load and cosmos.gl's own, then that many whole steps each, on two
// simulations of one context: every node where the other's stands, and the
// random numbers' state the same.
import { GraphSimulation, webgl2Adapter } from '../../desktop-cosmos.js'
import { layoutConfig, layoutSideMost, type LayoutForces } from '../../../src/lib/graph-layout.js'
import { buildLoad, LayoutRandom, type LoadData } from '../../../src/lib/graph-load.js'
import { log, params, result, seedPositions, type Graph } from './common.js'

interface PreparedSim {
  loadPrepared(data: LoadData, alpha: number, bandBytes: number): Array<{ bytes: number; run(): void }>
  store: { random: LayoutRandom }
}

const FORCES: LayoutForces = {
  linkDistance: 70, linkSpring: 1, repulsion: 32, gravity: 0.1, centre: 0,
  friction: 0.85, decay: 300, collision: 1, padding: 3, linkVariation: [1, 1],
}

export async function appLoad(g: Graph, size: string): Promise<void> {
  const tags = params['tags'] === '1'
  const repeat = Number(params['repeat'] ?? 3)
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  document.body.appendChild(canvas)
  const gl = canvas.getContext('webgl2')!
  const side = layoutSideMost(gl)

  // The GL calls that hand data over, timed where they're called.
  let parts: Record<string, number> = {}
  const add = (k: string, ms: number) => { parts[k] = (parts[k] ?? 0) + ms }
  const glo = gl as unknown as Record<string, (...a: unknown[]) => unknown>
  for (const name of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'bufferData', 'bufferSubData', 'readPixels', 'finish']) {
    const f = glo[name]!.bind(gl)
    glo[name] = (...a: unknown[]) => { const t = performance.now(); const r = f(...a); add(`gl.${name}`, performance.now() - t); return r }
  }

  const device = webgl2Adapter.attach(gl)
  const sim = new GraphSimulation({ spaceSize: side, enableSimulation: true, rescalePositions: false, randomSeed: 1 }, device)
  await sim.ready

  // The run, as GpuLayout.load builds it: every shown node, the seed mapped into the space.
  const node = new Uint8Array(g.n)
  for (let i = 0; i < g.n; i++) node[i] = tags || g.kind[i] === 0 ? 1 : 0
  const at = new Int32Array(g.n).fill(-1)
  let n = 0
  for (let i = 0; i < g.n; i++) if (node[i]) at[i] = n++
  const pairs: number[] = []
  for (let e = 0; e < g.m; e++) {
    const a = at[g.edges[2 * e]!]!, b = at[g.edges[2 * e + 1]!]!
    if (a >= 0 && b >= 0 && a !== b) pairs.push(a, b)
  }
  const links = Float32Array.from(pairs)
  const seed = seedPositions(g)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (let i = 0; i < g.n; i++) if (node[i]) {
    minX = Math.min(minX, seed[2 * i]!); maxX = Math.max(maxX, seed[2 * i]!)
    minY = Math.min(minY, seed[2 * i + 1]!); maxY = Math.max(maxY, seed[2 * i + 1]!)
  }
  const scale = (side * 0.8) / Math.max(1, maxX - minX, maxY - minY)
  log(`run: ${n} nodes, ${links.length / 2} links, space ${side}, scale ${scale.toFixed(3)}`)

  if (params['check']) return check(g, gl, side, links, n, at, seed, minX, minY, scale, Number(params['check']))
  const prepared = params['prepared'] === '1'
  const random = new LayoutRandom(1)
  ;(sim as unknown as PreparedSim).store.random = random

  const so = sim as unknown as Record<string, Record<string, unknown>>
  const timeNamed = (obj: Record<string, unknown> | undefined, label: string, names: string[]) => {
    if (!obj) return () => {}
    const restore: Array<() => void> = []
    const proto = Object.getPrototypeOf(obj) as Record<string, unknown>
    for (const name of names) {
      const f = proto[name]
      if (typeof f !== 'function') continue
      ;(obj as Record<string, unknown>)[name] = (...a: unknown[]) => {
        const t = performance.now()
        const r = (f as (...a: unknown[]) => unknown).apply(obj, a)
        add(`${label}.${name}`, performance.now() - t)
        return r
      }
      restore.push(() => { delete (obj as Record<string, unknown>)[name] })
    }
    return () => { for (const r of restore) r() }
  }

  const loads: Array<Record<string, number>> = []
  for (let k = 0; k < repeat; k++) {
    parts = {}
    const positions = new Float32Array(2 * n)
    const sizes = new Float32Array(n)
    for (let i = 0; i < g.n; i++) {
      const j = at[i]!
      if (j < 0) continue
      positions[2 * j] = (seed[2 * i]! - minX) * scale + side * 0.1
      positions[2 * j + 1] = (seed[2 * i + 1]! - minY) * scale + side * 0.1
      sizes[j] = 2 * 8 * scale
    }
    const undo = [
      timeNamed(so['data'], 'data', ['update', 'updatePoints', 'updatePointColor', 'updatePointSize', 'updatePointShape', 'updatePointImageIndices', 'updatePointImageSizes', 'updateLinks', 'updateLinkColor', 'updateLinkWidth', 'updateArrows', 'updateLinkStyles', 'updateLinkStrength', 'updateClusters', '_groupLinksByPoint', '_calculateDegrees']),
      timeNamed(so['points'], 'points', ['updatePositions', 'updateSize', 'initPrograms', 'writePositionTexture', 'ensurePositionTextures', 'ensureSimulationResources', 'updateReversedPointIndexBuffer', 'updatePointStatus', 'updatePinnedStatus', 'updateExit', 'updateSampledPointsGrid', 'gatherTrackers', 'markPositionsChanged', 'discardPendingPick']),
      timeNamed(so['forceManyBody'], 'manyBody', ['create', 'initPrograms', 'createLevels']),
      timeNamed(so['forceLinkIncoming'], 'linkIn', ['create', 'initPrograms']),
      timeNamed(so['forceLinkOutgoing'], 'linkOut', ['create', 'initPrograms']),
      timeNamed(so['forceCenter'], 'centre', ['create', 'initPrograms']),
      timeNamed(so['clusters'], 'clusters', ['create', 'initPrograms']),
      timeNamed(so as unknown as Record<string, unknown>, 'sim', ['setConfig', 'setPointPositions', 'setPointSizes', 'setLinks', 'setPinnedPoints', 'applyData', 'updateTextureSizes', 'applyDataUpdates', 'initPrograms', 'start']),
    ]
    let cpu: number
    if (prepared) {
      // The thread's part, timed apart: the app builds it off the window's thread.
      const tb = performance.now()
      const data = buildLoad({ positions, sizes, pinned: new Uint8Array(n), links: links.slice(), random: random.state })
      parts['thread.buildLoad'] = performance.now() - tb
      const t = performance.now()
      sim.setConfig(layoutConfig(FORCES, scale))
      const pieces = (sim as unknown as PreparedSim).loadPrepared(data, 1, 4 << 20)
      let longest = 0
      let bytes = 0
      for (const piece of pieces) {
        const tp = performance.now()
        piece.run()
        const ms = performance.now() - tp
        bytes += piece.bytes
        if (ms > longest) longest = ms
        add(piece.bytes > 0 ? 'piece.upload' : 'piece.setup', ms)
      }
      sim.start(1)
      cpu = performance.now() - t
      parts['pieces'] = pieces.length
      parts['pieceLongest'] = longest
      parts['uploadMB'] = bytes / 1e6
    } else {
      const t = performance.now()
      sim.setConfig(layoutConfig(FORCES, scale))
      sim.setPointPositions(positions, true)
      sim.setPointSizes(sizes)
      sim.setLinks(links)
      sim.setPinnedPoints([])
      sim.applyData(1)
      sim.start(1)
      cpu = performance.now() - t
    }
    // What the GPU still does with it, waited for.
    const t2 = performance.now()
    gl.finish()
    const after = performance.now() - t2
    for (const u of undo) u()
    const row: Record<string, number> = { total: Math.round(cpu), gpuAfter: Math.round(after) }
    for (const [key, ms] of Object.entries(parts).sort((a, b) => b[1] - a[1])) if (ms >= 0.5) row[key] = Math.round(ms * 10) / 10
    loads.push(row)
    log(`load ${k + 1}: ${JSON.stringify(row)}`)
    await new Promise(r => setTimeout(r, 200))
  }
  result({ test: 'app-load', size, tags, prepared, nodes: n, links: links.length / 2, side, loads })
  sim.destroy()
}

/** A prepared load against cosmos.gl's own, then `steps` whole steps of each. */
async function check(
  g: Graph, gl: WebGL2RenderingContext, side: number, links: Float32Array, n: number, at: Int32Array,
  seed: Float32Array, minX: number, minY: number, scale: number, steps: number,
): Promise<void> {
  const forces: LayoutForces = { ...FORCES, linkVariation: [0.8, 1.2] }
  const positions = new Float32Array(2 * n)
  const sizes = new Float32Array(n)
  const pinned = new Uint8Array(n)
  for (let i = 0; i < g.n; i++) {
    const j = at[i]!
    if (j < 0) continue
    positions[2 * j] = (seed[2 * i]! - minX) * scale + side * 0.1
    positions[2 * j + 1] = (seed[2 * i + 1]! - minY) * scale + side * 0.1
    sizes[j] = (4 + (j % 13)) * scale
    if (j % 97 === 0) pinned[j] = 1
  }
  const state = new LayoutRandom(42).state
  const make = async () => {
    const sim = new GraphSimulation({ spaceSize: side, enableSimulation: true, rescalePositions: false, randomSeed: 1 }, webgl2Adapter.attach(gl))
    await sim.ready
    const random = new LayoutRandom()
    random.state = state
    ;(sim as unknown as PreparedSim).store.random = random
    sim.setConfig(layoutConfig(forces, scale))
    return { sim, random }
  }
  // cosmos.gl's own load.
  const own = await make()
  const pinList: number[] = []
  for (let k = 0; k < n; k++) if (pinned[k]) pinList.push(k)
  own.sim.setPointPositions(positions.slice(), true)
  own.sim.setPointSizes(sizes.slice())
  own.sim.setLinks(links.slice())
  own.sim.setPinnedPoints(pinList)
  own.sim.applyData(1)
  own.sim.start(1)
  // The prepared one.
  const mine = await make()
  const data = buildLoad({ positions: positions.slice(), sizes: sizes.slice(), pinned, links: links.slice(), random: state })
  // `--spoil=<part>`: one texture left wrong, to see the check catch it.
  const spoil = params['spoil']
  if (spoil === 'random') data.linkIn?.random.fill(0.5)
  if (spoil === 'repulsion') data.repulsion.fill(0)
  if (spoil === 'pinned') data.pinnedTexels.fill(0)
  if (spoil === 'sizes') data.collisionSizes.fill(1)
  for (const piece of (mine.sim as unknown as PreparedSim).loadPrepared(data, 1, 4 << 20)) piece.run()
  mine.random.state = data.random
  mine.sim.start(1)
  const loadSame = JSON.stringify(own.random.state) === JSON.stringify(mine.random.state)
  const at0 = { own: own.sim.getPointPositionsArray(), mine: mine.sim.getPointPositionsArray() }
  for (let k = 0; k < steps; k++) {
    own.sim.step()
    mine.sim.step()
  }
  const a = own.sim.getPointPositionsArray()
  const b = mine.sim.getPointPositionsArray()
  let most = 0
  let apart = 0
  let moved = 0
  for (let k = 0; k < 2 * n; k++) {
    const d = Math.abs(a[k]! - b[k]!)
    if (!(d === 0)) apart++
    if (d > most || Number.isNaN(d)) most = Number.isNaN(d) ? Infinity : d
    if (a[k] !== at0.own[k]) moved++
  }
  let startApart = 0
  for (let k = 0; k < 2 * n; k++) if (at0.own[k] !== at0.mine[k]) startApart++
  const stepsSame = JSON.stringify(own.random.state) === JSON.stringify(mine.random.state)
  log(`check: ${n} nodes, ${links.length / 2} links, ${steps} steps; start apart ${startApart}; after: ${apart} coordinates apart, most ${most}; ${moved} moved; random same after load ${String(loadSame)}, after steps ${String(stepsSame)}`)
  result({ test: 'app-load', check: steps, nodes: n, links: links.length / 2, startApart, apart, most, moved, loadSame, stepsSame })
  own.sim.destroy()
  mine.sim.destroy()
}

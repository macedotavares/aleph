// EA14d, the measure before the layout (docs/plans/ea14-the-graph-at-a-million.md,
// EA14d): cosmos.gl's simulation runs a first layout while the app's own
// drawing (lib/graph-gl.ts and the overlay) paints every frame with the
// camera moving. Two hand-offs of the places to the drawing:
//
// - `async`: the simulation on a device of its own; each frame, if no copy
//   is in flight, `getPointPositionsAsync` asks for the places, and when they
//   land they go into the scene and the drawing uploads them.
// - `shared`: the simulation on a luma.gl device attached to the drawing's
//   own WebGL2 context; each step, a GPU pass copies its position texture
//   into the drawing's places texture, no read back. The CPU's copy (labels,
//   hover, the level of detail's sample) is read back four times a second.
//
// Reported: a step's GPU time alone (timer queries), the gaps between the
// window's frames while the layout runs (16.7 ms is 60 a second), long
// tasks, and the hand-off's cost on the window's thread.
//
// `--cosmos=desktop` runs the desktop's patched copy (EA14d, part 2: a node's
// links a range a pass), and `--passes=1` then times each link pass at a few
// ranges: its first pass, which walks every node's first links, and its
// second, which only the busy nodes reach.
import { GraphSimulation as OwnSimulation } from '@cosmos.gl/graph'
import { webgl2Adapter as ownAdapter } from '@luma.gl/webgl'
import { GraphSimulation as DesktopSimulation, webgl2Adapter as desktopAdapter } from '../../desktop-cosmos.js'
import { GraphLayer } from '../../../src/lib/graph-gl.js'
import { paintOverlay } from '../../../src/lib/graph-canvas.js'
import { ColorChannels } from '../../../src/lib/graph-paints.js'
import type { GraphCamera } from '../../../src/lib/graph-scene.js'
import { DPR, H, W, cameraPath, frame, log, png, radius, result, seedPositions, sleep, stats, type Graph } from './common.js'
import { PAINTS, sceneOf } from './app-draw.js'

const SPACE = Number(new URLSearchParams(location.search).get('space') ?? 8192)

interface TimerExt {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

/** GPU time of what `fn` issues, by a timer query; null where the GPU has no timer. */
async function gpuTime(gl: WebGL2RenderingContext, fn: () => void): Promise<number | null> {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null
  if (!ext) {
    fn()
    return null
  }
  const q = gl.createQuery()!
  gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
  fn()
  gl.endQuery(ext.TIME_ELAPSED_EXT)
  for (let i = 0; i < 600; i++) {
    await sleep(5)
    if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT)
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number
      gl.deleteQuery(q)
      return disjoint ? null : ns / 1e6
    }
  }
  gl.deleteQuery(q)
  return null
}

const COPY_VS = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`
// Writes texel (x, y) of the drawing's places: node i = y * width + x, read
// from cosmos.gl's square texture at (i % size, i / size).
const COPY_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D from;
uniform int size;
uniform int width;
uniform int count;
out vec4 place;
void main() {
  int i = int(gl_FragCoord.y) * width + int(gl_FragCoord.x);
  if (i >= count) { place = vec4(0.0); return; }
  vec4 p = texelFetch(from, ivec2(i % size, i / size), 0);
  place = vec4(p.xy, 0.0, 1.0);
}`

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    gl.attachShader(p, s)
  }
  gl.bindAttribLocation(p, 0, 'corner')
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
  return p
}

/** The GPU pass that copies cosmos.gl's places into the drawing's texture. */
function placesCopier(gl: WebGL2RenderingContext, layer: GraphLayer, count: number) {
  gl.getExtension('EXT_color_buffer_float')
  const inner = layer as unknown as { places: WebGLTexture; rows: number; placesVersion: number }
  const program = compile(gl, COPY_VS, COPY_FS)
  const fb = gl.createFramebuffer()!
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, inner.places, 0)
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`places not renderable: ${status}`)
  const corners = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, corners)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const vao = gl.createVertexArray()!
  gl.bindVertexArray(vao)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)
  const at = (n: string) => gl.getUniformLocation(program, n)
  const WIDTH = 2048
  return (texture: WebGLTexture, size: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.viewport(0, 0, WIDTH, inner.rows)
    gl.disable(gl.BLEND)
    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(at('from'), 0)
    gl.uniform1i(at('size'), size)
    gl.uniform1i(at('width'), WIDTH)
    gl.uniform1i(at('count'), count)
    gl.bindVertexArray(vao)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.bindVertexArray(null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    inner.placesVersion++
  }
}

export async function appLayout(g: Graph, size: string): Promise<void> {
  const q = new URLSearchParams(location.search)
  const handoff = q.get('handoff') ?? 'async'
  const seconds = Number(q.get('seconds') ?? 10)
  const every = Number(q.get('every') ?? 1)
  const collision = Number(q.get('collision') ?? 0)
  const cpuEveryMs = Number(q.get('cpuEvery') ?? 250)

  const make = () => {
    const c = document.createElement('canvas')
    c.width = W * DPR
    c.height = H * DPR
    c.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px`
    document.body.appendChild(c)
    return c
  }
  const glc = make()
  const over = make()

  // The seed, rescaled into cosmos.gl's space as it would rescale it.
  const seed = seedPositions(g)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < g.n; i++) {
    x0 = Math.min(x0, seed[2 * i]!); x1 = Math.max(x1, seed[2 * i]!)
    y0 = Math.min(y0, seed[2 * i + 1]!); y1 = Math.max(y1, seed[2 * i + 1]!)
  }
  const scale = (0.8 * SPACE) / Math.max(x1 - x0, y1 - y0)
  const pos = new Float32Array(2 * g.n)
  for (let i = 0; i < g.n; i++) {
    pos[2 * i] = SPACE / 2 + (seed[2 * i]! - (x0 + x1) / 2) * scale
    pos[2 * i + 1] = SPACE / 2 + (seed[2 * i + 1]! - (y0 + y1) / 2) * scale
  }

  const scene = sceneOf(g, pos)
  const channels = new ColorChannels()
  const layer = new GraphLayer(glc, scene, channels)
  const gl = glc.getContext('webgl2')!
  const ctx = over.getContext('2d')!
  const view = { width: W, height: H, dpr: DPR }

  const config = {
    spaceSize: SPACE,
    randomSeed: 1,
    simulationCollision: collision,
    rescalePositions: false,
    enableSimulation: true,
    ...Object.fromEntries((q.get('cfg') ?? '').split(',').filter(Boolean).map(kv => { const [k, v] = kv.split(':'); return [k!, Number(v)] })),
  }
  const t0 = performance.now()
  const desktop = q.get('cosmos') === 'desktop'
  const GraphSimulation = desktop ? DesktopSimulation : OwnSimulation
  const webgl2Adapter = desktop ? desktopAdapter : ownAdapter
  const device = handoff === 'shared' ? webgl2Adapter.attach(gl) : undefined
  const sim = new GraphSimulation(config, device)
  const sizes = new Float32Array(g.n)
  for (let i = 0; i < g.n; i++) sizes[i] = radius(g, i) * 2
  // `plain`: the links alone, the tag edges left out (EA14a's measure).
  const plain = q.get('links') === 'plain'
  const linkList: number[] = []
  if (q.get('links') !== 'none') for (let e = 0; e < g.m; e++) if (!plain || g.edgeKind[e] === 0) linkList.push(g.edges[2 * e]!, g.edges[2 * e + 1]!)
  const links = new Float32Array(linkList)
  let most = 0
  for (let i = 0; i < g.n; i++) most = Math.max(most, g.degree[i]!)
  log(`layout ${size} links ${links.length / 2}, the busiest node ${most} (all edges)`)
  sim.setPointPositions(pos, true)
  sim.setPointSizes(sizes)
  sim.setLinks(links)
  await sim.ready
  sim.applyData(1)
  const setupMs = performance.now() - t0
  const simGl = (sim.device as unknown as { gl: WebGL2RenderingContext }).gl

  // 1. A step's GPU time alone, after a few to warm up.
  for (let i = 0; i < 5; i++) sim.step()
  await sim.getPointPositionsAsync()
  const stepGpu: number[] = []
  for (let i = 0; i < 15; i++) {
    const ms = await gpuTime(simGl, () => sim.step())
    if (ms !== null) stepGpu.push(ms)
  }
  // The same by the clock: twenty steps, then a read that waits for them.
  sim.getPointPositionsArray()
  const w0 = performance.now()
  for (let i = 0; i < 20; i++) sim.step()
  sim.getPointPositionsArray()
  const stepWall = (performance.now() - w0) / 20
  const nans = (a: Float32Array) => { let k = 0; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]!)) k++; return k }
  const after = sim.getPointPositionsArray()
  let zeros = 0
  for (let i = 0; i < after.length; i++) if (after[i] === 0) zeros++
  log(`layout ${size} ${handoff} space ${SPACE} step gpu ${JSON.stringify(stats(stepGpu))} wall ${stepWall.toFixed(1)} nan ${nans(after)} zeros ${zeros} lost ${String(simGl.isContextLost())} sample ${String(Array.from(after.slice(0, 4)).map(v => v.toFixed(1)))}`)
  // Each pass of a step alone, by the clock: a one-pixel read waits for it
  // (shared only: the read is on the drawing's context, which runs it).
  if (q.get('passes') && handoff === 'shared') {
    const s = sim as unknown as Record<string, any>
    const pts = s['points']
    const mb = s['forceManyBody']
    const buf = new Float32Array(2 * g.n)
    const sync = () => sim.getPointPositionsArray(buf)
    const base: number[] = []
    for (let r = 0; r < 6; r++) {
      sync()
      const a = performance.now()
      sync()
      base.push(performance.now() - a)
    }
    const read = stats(base.slice(1)).median
    const passes: Array<[string, () => void]> = [
      ['gravity', () => { pts.swapFbo(); s['forceGravity'].run(); pts.updatePosition() }],
      ['manyBody.levels', () => { pts.swapFbo(); mb.drawLevels() }],
      ['manyBody.nearField', () => mb.drawNearFieldSlots()],
      ['manyBody.forces', () => { mb.drawForces(); pts.updatePosition() }],
      ['linkIn', () => { pts.swapFbo(); s['forceLinkIncoming'].run(); pts.updatePosition() }],
      ['linkOut', () => { pts.swapFbo(); s['forceLinkOutgoing'].run(); pts.updatePosition() }],
    ]
    const li = s['forceLinkIncoming']
    const lo = s['forceLinkOutgoing']
    if (typeof lo.runPass === 'function') {
      // Each link pass ten times between two reads: ANGLE defers work to the
      // pass that reads it, so one pass alone reads roughly.
      log(`layout ${size} the busiest node's links, in ${String(li.maxPointDegree)}, out ${String(lo.maxPointDegree)}`)
      const tenTimes: Record<string, number> = {}
      // Waits on a fence for the GPU's queue to empty: WebGL signals one only
      // between tasks, so it's polled from a timer.
      const drain = async () => {
        const f = simGl.fenceSync(simGl.SYNC_GPU_COMMANDS_COMPLETE, 0)!
        simGl.flush()
        while (simGl.getSyncParameter(f, simGl.SYNC_STATUS) !== simGl.SIGNALED) await sleep(0)
        simGl.deleteSync(f)
      }
      const timeTen = async (name: string, f: any, per: number, r: number) => {
        const ms: number[] = []
        for (let k = 0; k < 4; k++) {
          sync()
          await drain()
          const a = performance.now()
          s['withExternalDeviceState'](() => {
            f.linksPerPass = per
            for (let t = 0; t < 10; t++) { pts.swapFbo(); f.runPass(Math.min(r, f.passes - 1)); pts.updatePosition() }
            f.linksPerPass = Infinity
          })
          await drain()
          ms.push((performance.now() - a) / 10)
        }
        tenTimes[name] = Math.round(stats(ms.slice(1)).median * 100) / 100
      }
      for (const per of [Infinity, 16384, 4096, 1024]) {
        for (const [name, f] of [['linkIn', li], ['linkOut', lo]] as const) {
          await timeTen(`${name} ${per} first`, f, per, 0)
          if (per !== Infinity) await timeTen(`${name} ${per} second`, f, per, 1)
        }
      }
      await timeTen('update', { linksPerPass: 0, passes: 1, runPass: () => {} }, Infinity, 0)
      log(`layout ${size} link passes, each the median of ten in a row ${JSON.stringify(tenTimes)}`)
    }
    const times: Record<string, number[]> = {}
    for (let r = 0; r < 6; r++) {
      for (const [name, run] of passes) {
        sync()
        const a = performance.now()
        s['withExternalDeviceState'](run)
        sync()
        ;(times[name] ??= []).push(performance.now() - a - read)
        if (r === 0) { const k = nans(buf); if (k > 0) log(`layout ${size} nan after ${name}: ${k}`) }
      }
    }
    const medians = Object.fromEntries(Object.entries(times).map(([k, v]) => [k, stats(v.slice(1)).median]))
    log(`layout ${size} passes ${JSON.stringify(medians)} levels ${String(mb.levels)} nearFieldSlots ${String(mb.nearFieldSlots)} read ${read}`)
  }
  if (seconds === 0) {
    result({ handoff, cfg: q.get('cfg'), stepGpu: stats(stepGpu) })
    sim.destroy()
    layer.dispose()
    return
  }

  // 2. The layout while the camera moves.
  const copy = handoff === 'shared' ? placesCopier(gl, layer, g.n) : null
  const out = new Float32Array(2 * g.n)
  let inFlight = false
  let asked = 0
  const latency: number[] = []
  const landMs: number[] = []
  let lastCpu = 0
  const land = (a: Float32Array) => {
    const s = performance.now()
    for (let i = 0; i < g.n; i++) {
      scene.x[i] = a[2 * i]!
      scene.y[i] = a[2 * i + 1]!
    }
    if (handoff === 'async') layer.placesChanged()
    landMs.push(performance.now() - s)
  }
  const fitCam: GraphCamera = (() => {
    const k = 0.92 * Math.min(W, H) / SPACE
    return { k, x: W / 2 - k * SPACE / 2, y: H / 2 - k * SPACE / 2 }
  })()
  const path = cameraPath(fitCam, 120, 1)
  const gaps: number[] = []
  const frameCpu: number[] = []
  const long: number[] = []
  const obs = new PerformanceObserver(list => { for (const e of list.getEntries()) long.push(Math.round(e.duration)) })
  obs.observe({ type: 'longtask', buffered: false })
  // `slice`: a step cut into jobs, one a frame (shared only): the repulsion's
  // last pass drawn in `slice` bands of the points texture, by a scissor;
  // every other pass whole. 0: whole steps.
  const slice = Number(q.get('slice') ?? 0)
  const jobsPerFrame = Number(q.get('jobs') ?? 1)
  const stepJobs = (): Array<() => void> => {
    const s = sim as unknown as Record<string, any>
    const pts = s['points']
    const mb = s['forceManyBody']
    const store = s['store']
    const side: number = store.pointsTextureSize
    const band = Math.ceil(side / slice)
    const guard = (run: () => void) => () => s['withExternalDeviceState'](run)
    const list: Array<() => void> = []
    if (s['config'].simulationGravity) list.push(guard(() => { pts.swapFbo(); s['forceGravity'].run(); pts.updatePosition() }))
    list.push(guard(() => { pts.swapFbo(); mb.drawLevels(); mb.drawNearFieldSlots() }))
    for (let r = 0; r < side; r += band) {
      const rows = Math.min(band, side - r)
      list.push(guard(() => {
        gl.enable(gl.SCISSOR_TEST)
        gl.scissor(0, r, side, rows)
        mb.drawForces()
        gl.disable(gl.SCISSOR_TEST)
      }))
    }
    list.push(guard(() => pts.updatePosition()))
    if (store.linksTextureSize) {
      list.push(guard(() => { pts.swapFbo(); s['forceLinkIncoming'].run(); pts.updatePosition() }))
      list.push(guard(() => { pts.swapFbo(); s['forceLinkOutgoing'].run(); pts.updatePosition() }))
    }
    list.push(() => { store.alpha += store.addAlpha(s['config'].simulationDecay) })
    return list
  }
  if (slice > 0 && q.get('jobtimes')) {
    const buf = new Float32Array(2 * g.n)
    const sync = () => sim.getPointPositionsArray(buf)
    const base: number[] = []
    for (let r = 0; r < 6; r++) { sync(); const a = performance.now(); sync(); base.push(performance.now() - a) }
    const read = stats(base.slice(1)).median
    const rows: number[][] = []
    for (let r = 0; r < 4; r++) {
      const list = stepJobs()
      const row: number[] = []
      for (const job of list) { sync(); const a = performance.now(); job(); sync(); row.push(Math.round(10 * (performance.now() - a - read)) / 10) }
      rows.push(row)
    }
    log(`layout ${size} jobs ms ${JSON.stringify(rows.slice(1))} read ${read}`)
  }
  let jobs: Array<() => void> = []
  let steps = 0
  let f = 0
  let last = await frame()
  const end = last + seconds * 1000
  while (last < end) {
    const s = performance.now()
    if (slice > 0) {
      for (let j = 0; j < jobsPerFrame; j++) {
        if (jobs.length === 0) jobs = stepJobs()
        jobs.shift()!()
        if (jobs.length === 0) {
          steps++
          if (copy) {
            const t = sim.getPointPositionTexture()
            if (t) copy((t.texture as unknown as { handle: WebGLTexture }).handle, t.textureSize)
          }
        }
      }
    } else if (f % every === 0) {
      sim.step()
      steps++
      if (copy) {
        const t = sim.getPointPositionTexture()
        if (t) copy((t.texture as unknown as { handle: WebGLTexture }).handle, t.textureSize)
      }
    }
    const wantCpu = handoff === 'async' || s - lastCpu >= cpuEveryMs
    if (wantCpu && !inFlight) {
      inFlight = true
      lastCpu = s
      asked = s
      void sim.getPointPositionsAsync(out).then(a => {
        latency.push(performance.now() - asked)
        land(a)
        inFlight = false
      })
    }
    layer.draw(path[f % path.length]!, view, PAINTS)
    paintOverlay(ctx, scene, path[f % path.length]!, view, { paints: PAINTS, channels })
    frameCpu.push(performance.now() - s)
    const t = await frame()
    gaps.push(t - last)
    last = t
    f++
  }
  obs.disconnect()
  while (inFlight) await sleep(10)
  // A picture of where it got to, the drawing's own places.
  layer.draw(fitCam, view, PAINTS)
  paintOverlay(ctx, scene, fitCam, view, { paints: PAINTS, channels })
  const c = document.createElement('canvas')
  c.width = W * DPR
  c.height = H * DPR
  const pc = c.getContext('2d')!
  pc.fillStyle = PAINTS.surface
  pc.fillRect(0, 0, c.width, c.height)
  pc.drawImage(glc, 0, 0)
  pc.drawImage(over, 0, 0)
  png(`layout-${handoff}-${size}-c${collision}.png`, c)

  const row = {
    handoff, seconds, every, slice, jobsPerFrame, links: q.get("links") ?? "all", collision, setupMs: Math.round(setupMs),
    stepGpu: stats(stepGpu), steps, stepsPerSecond: Math.round((10 * steps) / seconds) / 10,
    gaps: stats(gaps), slowFrames: gaps.map((g, i) => [i, Math.round(g)]).filter(([, g]) => g! > 34).slice(0, 12), frameCpu: stats(frameCpu), long: long.length, longMax: Math.max(0, ...long),
    readLatency: stats(latency.length ? latency : [0]), landMs: stats(landMs.length ? landMs : [0]), reads: latency.length,
    alpha: sim.progress,
  }
  log(`layout ${size} ${handoff} ${JSON.stringify(row)}`)
  result(row)
  sim.destroy()
  layer.dispose()
}

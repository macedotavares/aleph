// Drawing: each renderer's frame with everything on screen ("all") and
// zoomed in eight times ("in"), while the camera moves.
import { DPR, H, W, cameraPath, canvas, colour, fit, frame, log, png, positionsFor, radius, result, stats, type Camera, type Graph } from './common.js'
import { GLGraph, type EdgeMode } from './webgl.js'

const FRAMES = 120

export async function drawWebGL(g: Graph, size: string, layout?: string): Promise<void> {
  const pos = positionsFor(g, layout)
  const c = canvas()
  const t0 = performance.now()
  const r = new GLGraph(c, g, pos)
  r.finish()
  const setup = performance.now() - t0
  const base = fit(pos)
  const out: Record<string, unknown> = { renderer: 'webgl', layout: layout ?? 'seed', setupMs: Math.round(setup), edgesDrawn: r.m }
  for (let i = 0; i < 10; i++) { r.draw(base, 'lines'); r.finish(); await frame() }
  // The floor: a clear and the wait for the GPU, nothing drawn.
  const empty: number[] = []
  for (let f = 0; f < 60; f++) {
    const s = performance.now()
    r.gl.clear(r.gl.COLOR_BUFFER_BIT)
    r.finish()
    empty.push(performance.now() - s)
    await frame()
  }
  out['empty'] = stats(empty)
  for (const edges of ['none', 'lines', 'quads'] as EdgeMode[]) {
    for (const [view, zoom] of [['all', 1], ['in', 8]] as const) {
      const times: number[] = []
      for (const cam of cameraPath(base, FRAMES, zoom)) {
        const s = performance.now()
        r.draw(cam, edges, 1.5)
        r.finish()
        times.push(performance.now() - s)
        await frame()
      }
      out[`${edges}/${view}`] = stats(times)
      log(`webgl ${size} ${edges}/${view} ${JSON.stringify(stats(times))}`)
    }
  }
  // A layout running: new places uploaded every frame, then drawn.
  const moved = new Float32Array(pos)
  const up: number[] = []
  const total: number[] = []
  for (const cam of cameraPath(base, 60, 1)) {
    for (let i = 0; i < moved.length; i++) moved[i] = pos[i]! + Math.random() - 0.5
    const s = performance.now()
    r.upload(moved)
    const u = performance.now()
    r.draw(cam, 'lines')
    r.finish()
    up.push(u - s)
    total.push(performance.now() - s)
    await frame()
  }
  out['upload'] = stats(up)
  out['upload+lines/all'] = stats(total)
  r.draw(base, 'lines')
  r.finish()
  png(`webgl-${size}-${layout ?? 'seed'}-all.png`, c)
  r.draw(cameraPath(base, 1, 8)[0]!, 'quads', 1.5)
  r.finish()
  png(`webgl-${size}-${layout ?? 'seed'}-in.png`, c)
  result(out)
}

/** Today's way, made as cheap as it gets: one path a colour for the discs, one stroke for every edge. */
export async function drawCanvas(g: Graph, size: string, layout?: string): Promise<void> {
  const pos = positionsFor(g, layout)
  const c = canvas()
  const ctx = c.getContext('2d')!
  const base = fit(pos)
  const byColour = new Map<string, number[]>()
  for (let i = 0; i < g.n; i++) {
    const [r, gg, b, a] = colour(g, i)
    const key = `rgba(${Math.round(r * 255)},${Math.round(gg * 255)},${Math.round(b * 255)},${a})`
    let list = byColour.get(key)
    if (!list) byColour.set(key, (list = []))
    list.push(i)
  }
  const rad = Float32Array.from({ length: g.n }, (_, i) => radius(g, i))
  const paint = (cam: Camera) => {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0)
    ctx.fillStyle = '#fafaf8'
    ctx.fillRect(0, 0, W, H)
    ctx.beginPath()
    for (let e = 0; e < g.m; e++) {
      if (g.edgeKind[e] !== 0) continue
      const a = g.edges[2 * e]!, b = g.edges[2 * e + 1]!
      ctx.moveTo(pos[2 * a]! * cam.k + cam.x, pos[2 * a + 1]! * cam.k + cam.y)
      ctx.lineTo(pos[2 * b]! * cam.k + cam.x, pos[2 * b + 1]! * cam.k + cam.y)
    }
    ctx.strokeStyle = 'rgba(120,120,120,0.35)'
    ctx.lineWidth = 1
    ctx.stroke()
    const s = Math.min(cam.k, 1)
    for (const [key, list] of byColour) {
      ctx.beginPath()
      for (const i of list) {
        const x = pos[2 * i]! * cam.k + cam.x, y = pos[2 * i + 1]! * cam.k + cam.y
        if (x < -30 || y < -30 || x > W + 30 || y > H + 30) continue
        const r = Math.max(rad[i]! * s, 0.75)
        ctx.moveTo(x + r, y)
        ctx.arc(x, y, r, 0, Math.PI * 2)
      }
      ctx.fillStyle = key
      ctx.fill()
    }
    ctx.getImageData(0, 0, 1, 1)
  }
  const out: Record<string, unknown> = { renderer: 'canvas2d', layout: layout ?? 'seed' }
  for (const [view, zoom] of [['all', 1], ['in', 8]] as const) {
    const times: number[] = []
    const started = performance.now()
    for (const cam of cameraPath(base, 30, zoom)) {
      const s = performance.now()
      paint(cam)
      times.push(performance.now() - s)
      await frame()
      if (performance.now() - started > 30_000 && times.length >= 3) break
    }
    out[`lines/${view}`] = { ...stats(times), frames: times.length }
    log(`canvas ${size} ${view} ${JSON.stringify(stats(times))}`)
  }
  paint(base)
  png(`canvas-${size}-${layout ?? 'seed'}-all.png`, c)
  result(out)
}

/** The far view's level of detail: nodes as GPU points, no multisampling, edges long on screen dropped. */
export async function drawLod(g: Graph, size: string, layout?: string): Promise<void> {
  const pos = positionsFor(g, layout)
  const c = canvas()
  const r = new GLGraph(c, g, pos, { antialias: false })
  r.nodes = 'points'
  r.minLen = Number(new URLSearchParams(location.search).get('minLen') ?? 0)
  const base = fit(pos)
  const out: Record<string, unknown> = { renderer: 'webgl-lod', minLen: r.minLen, layout: layout ?? 'seed', edgesDrawn: r.m }
  for (let i = 0; i < 10; i++) { r.draw(base, 'short'); r.finish(); await frame() }
  for (const edges of ['none', 'short', 'short3'] as EdgeMode[]) {
    for (const [view, zoom] of [['all', 1], ['in', 8]] as const) {
      const times: number[] = []
      for (const cam of cameraPath(base, FRAMES, zoom)) {
        const s = performance.now()
        r.draw(cam, edges, 1, 0.5)
        r.finish()
        times.push(performance.now() - s)
        await frame()
      }
      out[edges + '/' + view] = stats(times)
      log('lod ' + size + ' ' + edges + '/' + view + ' ' + JSON.stringify(stats(times)))
    }
  }
  r.draw(base, 'short3', 1, 0.5)
  r.finish()
  png('lod-' + size + '-' + r.minLen + '-all.png', c)
  r.draw(cameraPath(base, 1, 8)[0]!, 'short3', 1, 0.5)
  r.finish()
  png('lod-' + size + '-' + r.minLen + '-in.png', c)
  result(out)
}

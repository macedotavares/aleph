// A layout in a worker: its steps, and what receiving them costs the window.
// With `draw=1` each step is drawn as it lands (the GPU run).
import { canvas, fit, log, longTasks, params, png, positionsFor, radius, result, saveLayout, seedPositions, stats, type Graph } from './common.js'
import { GLGraph } from './webgl.js'

export async function layoutWorker(kind: 'd3' | 'fa2', g: Graph, size: string): Promise<void> {
  const maxMs = Number(params['maxMs'] ?? 900_000)
  const sendEvery = Number(params['sendEvery'] ?? 1)
  const draw = params['draw'] === '1'
  const pos = seedPositions(g)
  const links: number[] = []
  for (let e = 0; e < g.m; e++) if (g.edgeKind[e] === 0) links.push(g.edges[2 * e]!, g.edges[2 * e + 1]!)
  const edges = new Uint32Array(links)
  const rad = Float32Array.from({ length: g.n }, (_, i) => radius(g, i))
  const gl = draw ? new GLGraph(canvas(), g, pos) : null
  const cam = fit(pos)
  const land: number[] = []
  const { value: end, long } = await longTasks(() => new Promise<any>(resolve => {
    const w = new Worker(`out/${kind}worker.js`)
    const t0 = performance.now()
    let first = 0
    w.onmessage = (ev: MessageEvent<any>) => {
      const d = ev.data
      if (d.kind === 'tick') {
        if (!first) first = performance.now() - t0
        if (gl) {
          const s = performance.now()
          gl.upload(d.pos)
          gl.draw(cam, 'lines')
          gl.finish()
          land.push(performance.now() - s)
        }
        if (d.tick % 10 === 0) log(`${kind} ${size} tick ${String(d.tick)} ${Math.round(d.ms)} ms${d.alpha ? ` alpha ${String(d.alpha.toFixed(3))}` : ''}`)
      } else {
        w.terminate()
        resolve({ ...d, firstTickMs: first, wallMs: performance.now() - t0 })
      }
    }
    w.onerror = e => { log(`worker error ${e.message}`); resolve({ error: e.message }) }
    const msg = kind === 'd3'
      ? { n: g.n, edges, radius: rad, pos, maxMs, sendEvery }
      : { n: g.n, edges, pos, iterations: Number(params['iterations'] ?? 300), maxMs, sendEvery }
    w.postMessage(msg)
  }))
  if (end.error) { result({ layout: kind, error: end.error }); return }
  saveLayout(`${kind}-${size}.bin`, end.pos)
  if (gl) {
    gl.upload(end.pos)
    gl.draw(fit(end.pos), 'lines')
    gl.finish()
    png(`layout-${kind}-${size}.png`, gl.gl.canvas as HTMLCanvasElement)
  }
  result({
    layout: kind, drawn: draw, setupMs: Math.round(end.setupMs), ticks: end.ticks.length, tick: stats(end.ticks),
    settled: end.settled, totalMs: Math.round(end.totalMs), wallMs: Math.round(end.wallMs),
    windowLongTasks: long.length, windowLongestMs: long.length ? Math.max(...long) : 0,
    landing: land.length ? stats(land) : null,
  })
}

/** A saved layout drawn to a picture, to judge it by eye. */
export async function picture(g: Graph, size: string, layout?: string): Promise<void> {
  const pos = positionsFor(g, layout)
  const gl = new GLGraph(canvas(), g, pos)
  gl.draw(fit(pos), 'lines', 1, Number(params['alpha'] ?? 0.25))
  gl.finish()
  png(`picture-${layout ?? 'seed'}.png`, gl.gl.canvas as HTMLCanvasElement)
  result({ picture: layout ?? 'seed' })
}

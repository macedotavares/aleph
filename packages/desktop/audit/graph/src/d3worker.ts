// Today's layout (GraphView.tsx's forces and decay) in a worker: each tick's
// places sent to the window as one transferred array, with the tick's time.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force'

interface Start { n: number; edges: Uint32Array; radius: Float32Array; pos: Float32Array; maxMs: number; sendEvery: number }

self.onmessage = (ev: MessageEvent<Start>) => {
  const { n, edges, radius, pos, maxMs, sendEvery } = ev.data
  const nodes = Array.from({ length: n }, (_, i) => ({ index: i, x: pos[2 * i]!, y: pos[2 * i + 1]!, vx: 0, vy: 0 }))
  const links = Array.from({ length: edges.length / 2 }, (_, e) => ({ source: edges[2 * e]!, target: edges[2 * e + 1]! }))
  const t0 = performance.now()
  const sim = forceSimulation(nodes)
    .force('link', forceLink(links).distance(70).strength(0.4))
    .force('charge', forceManyBody().strength(-30 * 7.3).distanceMax(400))
    .force('collide', forceCollide<{ index: number }>().radius(d => radius[d.index]! + 3))
    .force('centre-x', forceX(0).strength(0))
    .force('centre-y', forceY(0).strength(0))
    .alphaDecay(0.06)
    .alphaMin(0.01)
    .stop()
  const setupMs = performance.now() - t0
  const ticks: number[] = []
  const started = performance.now()
  let tick = 0
  while (sim.alpha() >= sim.alphaMin() && performance.now() - started < maxMs) {
    const s = performance.now()
    sim.tick()
    ticks.push(performance.now() - s)
    tick++
    if (tick % sendEvery === 0) {
      const out = new Float32Array(2 * n)
      for (let i = 0; i < n; i++) { out[2 * i] = nodes[i]!.x; out[2 * i + 1] = nodes[i]!.y }
      ;(self as unknown as Worker).postMessage({ kind: 'tick', tick, alpha: sim.alpha(), ms: ticks[ticks.length - 1], pos: out }, [out.buffer])
    }
  }
  const out = new Float32Array(2 * n)
  for (let i = 0; i < n; i++) { out[2 * i] = nodes[i]!.x; out[2 * i + 1] = nodes[i]!.y }
  ;(self as unknown as Worker).postMessage({ kind: 'end', setupMs, ticks, settled: sim.alpha() < sim.alphaMin(), totalMs: performance.now() - started, pos: out }, [out.buffer])
}

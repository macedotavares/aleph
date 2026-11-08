// ForceAtlas2 (graphology's, Barnes–Hut) in a worker, run on its own
// matrices built straight from the arrays: no graphology graph at a million.
// @ts-expect-error no types for the internals
import iterate from 'graphology-layout-forceatlas2/iterate.js'
// @ts-expect-error
import DEFAULTS from 'graphology-layout-forceatlas2/defaults.js'

const PPN = 10
const PPE = 3

interface Start { n: number; edges: Uint32Array; pos: Float32Array; iterations: number; maxMs: number; sendEvery: number }

self.onmessage = (ev: MessageEvent<Start>) => {
  const { n, edges, pos, iterations, maxMs, sendEvery } = ev.data
  const t0 = performance.now()
  const N = new Float32Array(n * PPN)
  for (let i = 0; i < n; i++) {
    const j = i * PPN
    N[j] = pos[2 * i]!
    N[j + 1] = pos[2 * i + 1]!
    N[j + 6] = 1
    N[j + 7] = 1
    N[j + 8] = 1
  }
  const m = edges.length / 2
  const E = new Float32Array(m * PPE)
  for (let e = 0; e < m; e++) {
    const s = edges[2 * e]!, t = edges[2 * e + 1]!
    E[e * PPE] = s * PPN
    E[e * PPE + 1] = t * PPN
    E[e * PPE + 2] = 1
    N[s * PPN + 6]! += 1
    N[t * PPN + 6]! += 1
  }
  const settings = { ...DEFAULTS, barnesHutOptimize: true, strongGravityMode: true, gravity: 0.05, scalingRatio: 10, slowDown: 1 + Math.log(n) }
  const setupMs = performance.now() - t0
  const ticks: number[] = []
  const started = performance.now()
  const snapshot = () => {
    const out = new Float32Array(2 * n)
    for (let i = 0; i < n; i++) { out[2 * i] = N[i * PPN]!; out[2 * i + 1] = N[i * PPN + 1]! }
    return out
  }
  for (let it = 0; it < iterations && performance.now() - started < maxMs; it++) {
    const s = performance.now()
    iterate(settings, N, E)
    ticks.push(performance.now() - s)
    if ((it + 1) % sendEvery === 0) {
      const out = snapshot()
      ;(self as unknown as Worker).postMessage({ kind: 'tick', tick: it + 1, ms: ticks[ticks.length - 1], pos: out }, [out.buffer])
    }
  }
  const out = snapshot()
  ;(self as unknown as Worker).postMessage({ kind: 'end', setupMs, ticks, totalMs: performance.now() - started, pos: out }, [out.buffer])
}

// The measure's shared pieces: the graph from its .bin, the look the app
// gives a node (nodeRadius, a tag's colour), the camera, and the results.
declare const require: (m: string) => any
const fs = require('fs')
const path = require('path')
const { ipcRenderer } = require('electron')

export const params = Object.fromEntries(new URLSearchParams(location.search)) as Record<string, string>
export const DIR = path.dirname(decodeURIComponent(location.pathname))
export const W = 1440
export const H = 900
export const DPR = 2

export interface Graph {
  n: number
  m: number
  tags: number
  kind: Uint8Array
  tag: Int16Array
  edges: Uint32Array
  edgeKind: Uint8Array
  degree: Uint32Array
}

export function loadGraph(size: string): Graph {
  const buf: Uint8Array = fs.readFileSync(path.join(DIR, `graph-${size}.bin`))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const [n = 0, m = 0, tags = 0] = new Int32Array(ab, 0, 3)
  let o = 12
  const kind = new Uint8Array(ab.slice(o, o + n)); o += n
  const tag = new Int16Array(ab.slice(o, o + 2 * n)); o += 2 * n
  const edges = new Uint32Array(ab.slice(o, o + 8 * m)); o += 8 * m
  const edgeKind = new Uint8Array(ab.slice(o, o + m))
  const degree = new Uint32Array(n)
  for (let e = 0; e < 2 * m; e++) {
    const node = edges[e]!
    degree[node] = (degree[node] ?? 0) + 1
  }
  return { n, m, tags, kind, tag, edges, edgeKind, degree }
}

/** `nodeRadius` in GraphView.tsx. */
export function radius(g: Graph, i: number): number {
  const muted = g.kind[i] === 0 && g.tag[i] === -1
  const base = muted ? 3 : 6
  const factor = muted ? 1.5 : 3
  const cap = muted ? 10 : 28
  return Math.min(cap, Math.max(base, base + Math.sqrt(g.degree[i]!) * factor))
}

const PALETTE = [
  [0.86, 0.36, 0.30], [0.30, 0.60, 0.86], [0.36, 0.70, 0.42], [0.85, 0.65, 0.25],
  [0.62, 0.42, 0.80], [0.20, 0.70, 0.70], [0.85, 0.45, 0.65], [0.55, 0.55, 0.30],
]
/** A node's colour, rgba 0..1: its tag's, or the faint ink of an untagged block. */
export function colour(g: Graph, i: number): [number, number, number, number] {
  const t = g.tag[i]!
  if (t < 0) return [0.55, 0.55, 0.58, 0.9]
  const c = PALETTE[t % PALETTE.length]!
  return [c[0]!, c[1]!, c[2]!, 1]
}

/** Seed places as the app's `seedPosition` spreads them, on a disc that grows with the graph. */
export function seedPositions(g: Graph): Float32Array {
  const pos = new Float32Array(2 * g.n)
  const R = Math.sqrt(g.n) * 18
  let s = 7
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < g.n; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * R
    pos[2 * i] = Math.cos(a) * r
    pos[2 * i + 1] = Math.sin(a) * r
  }
  return pos
}

/** Places a layout saved, else the seed. */
export function positionsFor(g: Graph, name?: string): Float32Array {
  if (name) {
    const file = path.join(DIR, 'layouts', name)
    if (fs.existsSync(file)) {
      const b: Uint8Array = fs.readFileSync(file)
      return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
    }
  }
  return seedPositions(g)
}

export function saveLayout(name: string, pos: Float32Array): void {
  fs.mkdirSync(path.join(DIR, 'layouts'), { recursive: true })
  fs.writeFileSync(path.join(DIR, 'layouts', name), Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength))
}

export interface Camera { k: number; x: number; y: number }

/** The camera that fits every place in the window, with a margin. */
export function fit(pos: Float32Array): Camera {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < pos.length; i += 2) {
    const x = pos[i]!, y = pos[i + 1]!
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  const k = 0.92 * Math.min(W / (x1 - x0), H / (y1 - y0))
  return { k, x: W / 2 - k * (x0 + x1) / 2, y: H / 2 - k * (y0 + y1) / 2 }
}

/** A camera path: `frames` steps panning and zooming around `base`, by `zoom` times. */
export function cameraPath(base: Camera, frames: number, zoom: number): Camera[] {
  const out: Camera[] = []
  for (let f = 0; f < frames; f++) {
    const t = f / frames
    const k = base.k * zoom * (1 + 0.15 * Math.sin(t * Math.PI * 2))
    // Zoom about the window's centre, drifting a little.
    const cx = (W / 2 - base.x) / base.k + 40 * Math.sin(t * 6.28)
    const cy = (H / 2 - base.y) / base.k + 40 * Math.cos(t * 6.28)
    out.push({ k, x: W / 2 - k * cx, y: H / 2 - k * cy })
  }
  return out
}

export function stats(xs: number[]): { median: number; p95: number; max: number; mean: number } {
  const s = [...xs].sort((a, b) => a - b)
  const at = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!
  const r = (v: number) => Math.round(v * 100) / 100
  return { median: r(at(0.5)), p95: r(at(0.95)), max: r(s[s.length - 1]!), mean: r(xs.reduce((a, b) => a + b, 0) / xs.length) }
}

export const result = (r: object) => ipcRenderer.send('result', r)
export const log = (s: string) => ipcRenderer.send('log', s)
export const done = () => ipcRenderer.send('done')
export const resetPeak = () => ipcRenderer.send('reset-peak')
export const png = (name: string, canvas: HTMLCanvasElement) => ipcRenderer.send('png', name, canvas.toDataURL('image/png'))
export const mainTest = (name: string, opts: object) => ipcRenderer.invoke('main-test', name, opts)
export const frame = () => new Promise<number>(r => requestAnimationFrame(r))
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export function canvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = W * DPR
  c.height = H * DPR
  c.style.width = `${W}px`
  c.style.height = `${H}px`
  document.body.appendChild(c)
  return c
}

/** Long tasks on the window's thread while `fn` runs. */
export async function longTasks<T>(fn: () => Promise<T>): Promise<{ value: T; long: number[] }> {
  const long: number[] = []
  const obs = new PerformanceObserver(list => { for (const e of list.getEntries()) long.push(Math.round(e.duration)) })
  obs.observe({ type: 'longtask', buffered: false })
  const value = await fn()
  await sleep(50)
  obs.disconnect()
  return { value, long }
}

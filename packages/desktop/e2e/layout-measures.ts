// What makes the Graph's layout readable, measured on its snapshot at the
// camera it stands at (EA14d, part 1d; docs/plans/ea14-the-graph-at-a-million.md,
// the answer of 2026-11-11): discs not covered, a node's linked neighbours
// near it, tag groups apart, link lengths even. On screen, each disc at the
// size it's drawn.
import type { GraphSnapshot } from './graph.js'
import { present } from '@aleph/shared'

export interface LayoutMeasures {
  nodes: number
  /** Share of shown nodes another disc covers by more than a tenth of the smaller's radius, %. */
  covered: number
  /** Of a node's linked neighbours, the share among its as many nearest nodes, mean. */
  neighboursNear: number
  /** Tagged blocks' silhouette by tag: −1 mixed, 0 touching, 1 apart. */
  groupsApart: number
  /** Link lengths' spread (standard deviation over mean): lower is more even. */
  linkSpread: number
}

export function measureLayout(scene: GraphSnapshot): LayoutMeasures {
  const nodes = scene.nodes.filter(n => !n.hidden)
  const at = new Map(nodes.map((n, i) => [n.id, i]))
  const n = nodes.length
  const X = nodes.map(d => d.sx)
  const Y = nodes.map(d => d.sy)
  const R = nodes.map(d => d.sr)
  const links: Array<[number, number]> = []
  for (const e of scene.edges) {
    if (e.hidden) continue
    const a = at.get(e.source)
    const b = at.get(e.target)
    if (a !== undefined && b !== undefined && a !== b) links.push([a, b])
  }
  const nb = nodes.map(() => new Set<number>())
  for (const [a, b] of links) {
    present(nb[a]).add(b)
    present(nb[b]).add(a)
  }
  const dist = (i: number, j: number) => Math.hypot(present(X[i]) - present(X[j]), present(Y[i]) - present(Y[j]))
  // Covered.
  const covered = new Set<number>()
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (dist(i, j) < present(R[i]) + present(R[j]) - 0.1 * Math.min(present(R[i]), present(R[j]))) {
        covered.add(i)
        covered.add(j)
      }
    }
  }
  // Neighbours near.
  let np = 0
  let npCount = 0
  for (let i = 0; i < n; i++) {
    const d = present(nb[i]).size
    if (d === 0 || d > 200) continue
    const nearest = Array.from({ length: n }, (_, j) => j)
      .filter(j => j !== i)
      .sort((a, b) => dist(i, a) - dist(i, b))
      .slice(0, d)
    np += nearest.filter(j => present(nb[i]).has(j)).length / d
    npCount++
  }
  // Groups apart.
  const groups = new Map<string, number[]>()
  nodes.forEach((d, i) => {
    if (d.kind !== 'block' || !d.tag) return
    const list = groups.get(d.tag) ?? []
    list.push(i)
    groups.set(d.tag, list)
  })
  for (const [t, list] of groups) if (list.length < 5) groups.delete(t)
  const meanTo = (i: number, list: number[]) => {
    let s = 0
    let c = 0
    for (const j of list) if (j !== i) { s += dist(i, j); c++ }
    return c === 0 ? 0 : s / c
  }
  let sil = 0
  let silCount = 0
  if (groups.size >= 2) {
    for (const [t, list] of groups) {
      for (const i of list) {
        const a = meanTo(i, list)
        let b = Infinity
        for (const [u, other] of groups) if (u !== t) b = Math.min(b, meanTo(i, other))
        sil += (b - a) / Math.max(a, b)
        silCount++
      }
    }
  }
  // Link lengths.
  const lens = links.map(([a, b]) => dist(a, b))
  const mean = lens.reduce((s, v) => s + v, 0) / Math.max(1, lens.length)
  const sd = Math.sqrt(lens.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, lens.length))
  const r3 = (v: number) => Math.round(v * 1000) / 1000
  return {
    nodes: n,
    covered: r3((100 * covered.size) / Math.max(1, n)),
    neighboursNear: r3(np / Math.max(1, npCount)),
    groupsApart: r3(silCount === 0 ? 0 : sil / silCount),
    linkSpread: r3(sd / Math.max(1e-9, mean)),
  }
}

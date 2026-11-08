// services/graph.ts sorts every node by code point; useGraphData's drawsTheSame
// builds a sorted string of every node and edge. Both copied as written.
import { randomUUID } from 'node:crypto'
function compareByCodePoint(a, b) {
  const ac = Array.from(a), bc = Array.from(b), n = Math.min(ac.length, bc.length)
  for (let i = 0; i < n; i++) { const x = ac[i].codePointAt(0), y = bc[i].codePointAt(0); if (x !== y) return x < y ? -1 : 1 }
  return ac.length === bc.length ? 0 : ac.length < bc.length ? -1 : 1
}
for (const n of [100000, 340000, 1000000]) {
  const nodes = Array.from({ length: n }, (_, i) => ({ kind: 'block', id: randomUUID(), tag: i % 7 ? 'livro' : null, label: 'A label of some forty characters, roughly' }))
  const m = 2 * n
  const edges = Array.from({ length: m }, () => ({ kind: 'link', source: nodes[(Math.random() * n) | 0].id, target: nodes[(Math.random() * n) | 0].id }))
  let t = performance.now()
  nodes.sort((a, b) => compareByCodePoint(a.id, b.id))
  const sortMs = performance.now() - t
  t = performance.now()
  const ns = nodes.map(x => `${x.kind} ${x.id} ${x.tag ?? ''} ${x.label}`).sort()
  const es = edges.map(e => `${e.kind} ${e.source} ${e.target}`).sort()
  const s = `${ns.join('\n')}\n--\n${es.join('\n')}`
  const shapeMs = performance.now() - t
  t = performance.now()
  const json = JSON.stringify({ nodes, edges })
  console.log(JSON.stringify({ n, sortMs: Math.round(sortMs), shapeMs: Math.round(shapeMs), shapeMB: Math.round(s.length / 1e5) / 10, jsonMs: Math.round(performance.now() - t), jsonMB: Math.round(json.length / 1e5) / 10 }))
}

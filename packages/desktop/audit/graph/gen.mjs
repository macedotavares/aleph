// Tile evalspace's graph up to N nodes: block nodes copied per tile, tags
// shared by every tile, one link in ten pointed at the same block in
// another tile. Writes graph-<N>.bin:
//   Int32 [nodes, edges, tags], Uint8 kind[nodes], Int16 tag[nodes],
//   Uint32 edge[2 * edges], Uint8 edgeKind[edges]
import { readFileSync, writeFileSync } from 'node:fs'

const [, , src, nArg, out] = process.argv
const g = JSON.parse(readFileSync(src, 'utf8'))
const target = Number(nArg)
const blocks = g.nodes.filter(n => n.k === 0).length
const tagCount = g.tags.length
const tiles = Math.ceil((target - tagCount) / blocks)
const n = tiles * blocks + tagCount
let seed = 42
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)

const kind = new Uint8Array(n)
const tag = new Int16Array(n)
for (let t = 0; t < tiles; t++) {
  for (let i = 0; i < blocks; i++) {
    kind[t * blocks + i] = 0
    tag[t * blocks + i] = g.nodes[i].t
  }
}
for (let k = 0; k < tagCount; k++) {
  kind[tiles * blocks + k] = 1
  tag[tiles * blocks + k] = k
}
const at = (t, i) => (i >= blocks ? tiles * blocks + (i - blocks) : t * blocks + i)
const perTile = g.edges.length
const linkEdges = g.edges.filter(e => e[2] === 0).length
const tagEdges = perTile - linkEdges
const m = tiles * perTile
const edge = new Uint32Array(2 * m)
const ekind = new Uint8Array(m)
let e = 0
for (let t = 0; t < tiles; t++) {
  for (const [a, b, k] of g.edges) {
    let tb = t
    if (k === 0 && tiles > 1 && rand() < 0.1) tb = Math.floor(rand() * tiles)
    edge[2 * e] = at(t, a)
    edge[2 * e + 1] = k === 1 ? at(t, b) : at(tb, b)
    ekind[e] = k
    e++
  }
}
const head = new Int32Array([n, m, tagCount])
const parts = [head, kind, tag, edge, ekind].map(a => Buffer.from(a.buffer, a.byteOffset, a.byteLength))
writeFileSync(out, Buffer.concat(parts))
console.log(`${out}: ${n} nodes (${tiles} tiles), ${m} edges (${tiles * linkEdges} links, ${tiles * tagEdges} to tags)`)

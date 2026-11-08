// labelZooms (src/lib/graph-labels.ts) timed on a saved layout's places.
import { readFileSync } from 'node:fs'
import { labelZooms, type LabelSite } from '../../../src/lib/graph-labels.js'
const [, , file, capArg] = process.argv
const b = readFileSync(file!)
const pos = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
const n = Math.min(pos.length / 2, Number(capArg ?? Infinity))
const sites: LabelSite[] = []
for (let i = 0; i < n; i++) sites.push({ x: pos[2 * i]!, y: pos[2 * i + 1]!, r: 4, width: 90, lines: 1 })
const t = performance.now()
labelZooms(sites)
console.log(JSON.stringify({ nodes: n, labelZoomsMs: Math.round(performance.now() - t) }))

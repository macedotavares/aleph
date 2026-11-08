// The main process's half: the kept graph read from the index, sent to the
// window in chunks, and the saved places as a file.
const { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const Database = require('../../node_modules/better-sqlite3')

const DIR = __dirname
const ms = t => Math.round((performance.now() - t) * 10) / 10

function loadBin(size, layout) {
  const b = readFileSync(join(DIR, `graph-${size}.bin`))
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
  const [n, m] = new Int32Array(ab, 0, 3)
  let o = 12
  const kind = new Uint8Array(ab.slice(o, o + n)); o += n
  const tag = new Int16Array(ab.slice(o, o + 2 * n)); o += 2 * n
  const edges = new Uint32Array(ab.slice(o, o + 8 * m)); o += 8 * m
  const edgeKind = new Uint8Array(ab.slice(o, o + m))
  let pos
  const lf = layout && join(DIR, 'layouts', layout)
  if (lf && existsSync(lf)) { const p = readFileSync(lf); pos = new Float32Array(p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength)) }
  else { pos = new Float32Array(2 * n); for (let i = 0; i < 2 * n; i++) pos[i] = (Math.random() - 0.5) * 20000 }
  return { n, m, kind, tag, edges, edgeKind, pos }
}

const CHUNK = 65536

/** Two shapes of a kept graph: a row a node and a row an edge, or blobs of 65,536 nodes. */
function buildDb(size) {
  mkdirSync(join(DIR, 'db'), { recursive: true })
  const file = join(DIR, 'db', `graph-${size}.db`)
  if (existsSync(file)) return file
  const g = loadBin(size)
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.exec(`CREATE TABLE graph_nodes (idx INTEGER PRIMARY KEY, id TEXT NOT NULL, kind INTEGER, tag INTEGER, x REAL, y REAL);
           CREATE TABLE graph_edges (source INTEGER, target INTEGER, kind INTEGER);
           CREATE TABLE graph_chunks (chunk INTEGER PRIMARY KEY, nodes BLOB, places BLOB);
           CREATE TABLE graph_edge_chunks (chunk INTEGER PRIMARY KEY, edges BLOB);`)
  const insN = db.prepare('INSERT INTO graph_nodes VALUES (?, ?, ?, ?, ?, ?)')
  const insE = db.prepare('INSERT INTO graph_edges VALUES (?, ?, ?)')
  db.transaction(() => {
    for (let i = 0; i < g.n; i++) insN.run(i, randomUUID(), g.kind[i], g.tag[i], g.pos[2 * i], g.pos[2 * i + 1])
    for (let e = 0; e < g.m; e++) insE.run(g.edges[2 * e], g.edges[2 * e + 1], g.edgeKind[e])
    const insC = db.prepare('INSERT INTO graph_chunks VALUES (?, ?, ?)')
    for (let c = 0; c * CHUNK < g.n; c++) {
      const a = c * CHUNK, b = Math.min(g.n, a + CHUNK)
      const nodes = Buffer.alloc((b - a) * 3)
      for (let i = a; i < b; i++) { nodes[(i - a) * 3] = g.kind[i]; nodes.writeInt16LE(g.tag[i], (i - a) * 3 + 1) }
      insC.run(c, nodes, Buffer.from(g.pos.buffer, 8 * a, 8 * (b - a)))
    }
    const insEC = db.prepare('INSERT INTO graph_edge_chunks VALUES (?, ?)')
    for (let c = 0; c * CHUNK * 2 < g.m; c++) {
      const a = c * CHUNK * 2, b = Math.min(g.m, a + CHUNK * 2)
      insEC.run(c, Buffer.from(g.edges.buffer, 8 * a, 8 * (b - a)))
    }
  })()
  db.close()
  return file
}

module.exports = {
  /** Read the kept graph both ways, then send the chunks to the window as they're read. */
  async open(win, { size, layout }) {
    const file = buildDb(size)
    const db = new Database(file, { readonly: true })
    const out = { dbMB: Math.round(statSync(file).size / 1e5) / 10 }
    // A row a node, a row an edge.
    let t = performance.now()
    const n = db.prepare('SELECT count(*) FROM graph_nodes').pluck().get()
    const pos = new Float32Array(2 * n), kind = new Uint8Array(n), tag = new Int16Array(n)
    let i = 0
    for (const [k, tg, x, y] of db.prepare('SELECT kind, tag, x, y FROM graph_nodes ORDER BY idx').raw().iterate()) {
      kind[i] = k; tag[i] = tg; pos[2 * i] = x; pos[2 * i + 1] = y; i++
    }
    out.rowsNodesMs = ms(t)
    t = performance.now()
    const ids = db.prepare('SELECT id FROM graph_nodes ORDER BY idx').pluck().all()
    out.rowsIdsMs = ms(t)
    t = performance.now()
    const m = db.prepare('SELECT count(*) FROM graph_edges').pluck().get()
    const edges = new Uint32Array(2 * m)
    let e = 0
    for (const [s, tg] of db.prepare('SELECT source, target FROM graph_edges').raw().iterate()) { edges[e++] = s; edges[e++] = tg }
    out.rowsEdgesMs = ms(t)
    // Blobs of 65,536 nodes, sent to the window as each is read.
    const sendStart = Date.now()
    t = performance.now()
    const chunks = db.prepare('SELECT chunk, nodes, places FROM graph_chunks ORDER BY chunk').raw().all()
    out.blobNodesMs = ms(t)
    t = performance.now()
    const edgeChunks = db.prepare('SELECT chunk, edges FROM graph_edge_chunks ORDER BY chunk').raw().all()
    out.blobEdgesMs = ms(t)
    t = performance.now()
    for (const [c, nodes, places] of chunks) {
      const p = new Float32Array(places.buffer.slice(places.byteOffset, places.byteOffset + places.byteLength))
      win.webContents.send('graph-chunk', { kind: 'nodes', c, sentAt: Date.now(), nodes: new Uint8Array(nodes), places: p })
    }
    for (const [c, ed] of edgeChunks) {
      win.webContents.send('graph-chunk', { kind: 'edges', c, sentAt: Date.now(), edges: new Uint32Array(ed.buffer.slice(ed.byteOffset, ed.byteOffset + ed.byteLength)) })
    }
    win.webContents.send('graph-chunk', { kind: 'end', sentAt: Date.now(), sendStart })
    out.sendMs = ms(t)
    out.nodes = n
    out.edges = m
    db.close()
    void ids
    return out
  },

  /** `.aleph/graph-positions.json` at this size, and two other shapes for the same places. */
  places(_win, { size }) {
    const b = readFileSync(join(DIR, `graph-${size}.bin`))
    const n = new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + 12))[0]
    const map = {}
    for (let i = 0; i < n; i++) map[randomUUID()] = [Math.round((Math.random() - 0.5) * 40000), Math.round((Math.random() - 0.5) * 40000)]
    const out = { nodes: n }
    let t = performance.now()
    const text = JSON.stringify(map)
    out.stringifyMs = ms(t)
    out.jsonMB = Math.round(Buffer.byteLength(text) / 1e5) / 10
    const f = join(DIR, 'db', `places-${size}.json`)
    mkdirSync(join(DIR, 'db'), { recursive: true })
    t = performance.now()
    writeFileSync(f, text)
    out.writeMs = ms(t)
    t = performance.now()
    JSON.parse(readFileSync(f, 'utf8'))
    out.readParseMs = ms(t)
    rmSync(f)
    // A file per bucket of the 4,096 the document keeps (EA13): what one moved node rewrites.
    out.perBucketKB = Math.round(Buffer.byteLength(text) / 4096 / 102.4) / 10
    // Binary: 16 bytes of id and two 32-bit numbers a node.
    out.binaryMB = Math.round((n * 24) / 1e5) / 10
    return out
  },
}

#!/usr/bin/env -S npx tsx
// EA7's measure (docs/plans/ea7-the-crdt-measured.md): Loro documents of a
// grown workspace, their size, their load and the memory they hold.
//
//   pnpm crdt-measure run --workspace <folder> --label 100k [--documents rich,tree,lists,lean] [--runs 5] [--keep <dir>] [--copies N] [--reuse]
//
// `run` loads the folder's org file into an index once (kept in `--keep`,
// or a folder of its own under the system's temporary one), then for each
// document builds it from the index in one process, and loads its snapshot
// in `--runs` fresh processes and once in Electron's own Node, so the
// memory each step reads is the document's alone. `--copies 10` builds
// each document from the index grown ten times (`Growth`), which is how a
// million is measured with no index of a million. `--reuse` keeps each
// document's earlier build and measures its loads again. The results go to
// `audit/results/crdt-<label>-<document>.json`.
//
// The steps it runs, each a process of its own:
//
//   pnpm crdt-measure index --workspace <folder> --out <dir>
//   pnpm crdt-measure build --index <dir> --document <name> --out <dir>
//   pnpm crdt-measure load --snapshot <file> --document <name> --sample <block>[:<node>]

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gzipSync, zstdCompressSync } from 'node:zlib'
import { openDatabase } from '../../electron/main/db/index.js'
import { loadWorkspace } from '../../electron/main/org-sync/load.js'
import { syncTagTemplate } from '../../electron/main/services/blocks.js'
import { AUTOMERGE, automerge, buildAutomerge, loadHandle, readAll as readAllAutomerge, writeOnce, type AutomergeName } from './automerge.js'
import { buildCopy, buildDocument, loro, SHAPES, wasmBytes, type DocumentName } from './documents.js'

const args = process.argv.slice(2)
const command = args[0]
function arg(name: string): string | undefined {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}
function need(name: string): string {
  const v = arg(name)
  if (v === undefined) {
    console.error(`--${name} is needed`)
    process.exit(1)
  }
  return v
}

const here = import.meta.dirname
const desktop = resolve(here, '../..')
const results = resolve(here, '../results')

interface Memory {
  /** The process's resident memory. */
  rss: number
  /** The JS heap in use. */
  heap: number
  /** The WASM build's linear memory, which holds the document. */
  wasm: number
}

function memory(): Memory {
  ;(globalThis as { gc?: () => void }).gc?.()
  const m = process.memoryUsage()
  return { rss: m.rss, heap: m.heapUsed, wasm: wasmBytes() }
}

const time = <T>(f: () => T): [T, number] => {
  const start = performance.now()
  const out = f()
  return [out, performance.now() - start]
}

/** The workspace's org file into an index at `out` (`index.db`). */
function index(): void {
  const folder = resolve(need('workspace'))
  const out = resolve(need('out'))
  const org = readdirSync(folder).find(f => f.endsWith('.org'))!
  const text = readFileSync(join(folder, org), 'utf8')
  const trashPath = join(folder, '.aleph', 'trash.org')
  const trash = existsSync(trashPath) ? readFileSync(trashPath, 'utf8') : ''
  mkdirSync(out, { recursive: true })
  const db = openDatabase(out)
  const [, ms] = time(() =>
    loadWorkspace(db, text, {
      syncTagTemplate: (dd, tag, now) => syncTagTemplate({ db: dd, requestOrgSync: () => {} }, tag, now),
      trash,
    }),
  )
  const blocks = (db.prepare('SELECT COUNT(*) AS n FROM blocks').get() as { n: number }).n
  db.close()
  console.log(JSON.stringify({ blocks, loadMs: Math.round(ms) }))
}

/** One document built from the index, its snapshots written to `out`. */
function build(): void {
  if (AUTOMERGE.includes(need('document') as AutomergeName)) return buildAm()
  const name = need('document') as DocumentName
  const out = resolve(need('out'))
  const db = openDatabase(resolve(need('index')))
  const before = memory()
  const [built, buildMs] = time(() => buildDocument(db, name, Number(arg('copies') ?? 1)))
  db.close()
  const after = memory()
  const [snapshot, snapshotMs] = time(() => built.doc.export({ mode: 'snapshot' }))
  const [shallow, shallowMs] = time(() => built.doc.export({ mode: 'shallow-snapshot', frontiers: built.doc.frontiers() }))
  writeFileSync(join(out, `${name}.snapshot`), snapshot)
  writeFileSync(join(out, `${name}.shallow`), shallow)
  console.log(
    JSON.stringify({
      document: name,
      blocks: built.blocks,
      places: built.places,
      sample: built.sample,
      buildMs: Math.round(buildMs),
      memory: { before, after },
      export: { snapshotMs: Math.round(snapshotMs), shallowMs: Math.round(shallowMs) },
      size: {
        snapshot: snapshot.byteLength,
        snapshotGzip: gzipSync(snapshot).byteLength,
        snapshotZstd: zstdCompressSync(snapshot).byteLength,
        shallow: shallow.byteLength,
        shallowGzip: gzipSync(shallow).byteLength,
        shallowZstd: zstdCompressSync(shallow).byteLength,
      },
    }),
  )
}

/** An Automerge document built from the index, saved to `out`; it has no shallow form. */
function buildAm(): void {
  const name = need('document') as AutomergeName
  const db = openDatabase(resolve(need('index')))
  const before = memory()
  const [built, buildMs] = time(() => buildAutomerge(db, name, Number(arg('copies') ?? 1)))
  db.close()
  const after = memory()
  const [saved, saveMs] = time(() => automerge().save(built.doc))
  writeFileSync(join(resolve(need('out')), `${name}.snapshot`), saved)
  console.log(
    JSON.stringify({
      document: name,
      blocks: built.blocks,
      places: built.places,
      sample: built.sample,
      buildMs: Math.round(buildMs),
      memory: { before, after },
      export: { snapshotMs: Math.round(saveMs) },
      size: { snapshot: saved.byteLength, snapshotGzip: gzipSync(saved).byteLength, snapshotZstd: zstdCompressSync(saved).byteLength },
    }),
  )
}

/** An Automerge document loaded into a handle in this fresh process, as `load` loads Loro's. */
function loadAm(): void {
  const name = need('document') as AutomergeName
  const block = need('sample').split(':')[0]!
  const bytes = readFileSync(resolve(need('snapshot')))
  const base = memory()
  const [doc, loadMs] = time(() => loadHandle(bytes))
  const loaded = memory()
  const [, firstWriteMs] = time(() => writeOnce(doc, name, block))
  const written = memory()
  const [read, readAllMs] = time(() => readAllAutomerge(doc))
  const readAll = memory()
  console.log(
    JSON.stringify({
      runtime: process.versions['electron'] !== undefined ? `electron ${process.versions['electron']}` : `node ${process.versions.node}`,
      loadMs,
      firstWriteMs,
      readAllMs,
      nodesRead: read,
      memory: { base, loaded, written, readAll },
    }),
  )
}

/** Copy `--k` of the index grown `--copies` times, onto `--base`, its update written to `--out`. */
function copy(): void {
  const name = need('document') as DocumentName
  const db = openDatabase(resolve(need('index')))
  const base = readFileSync(resolve(need('base')))
  const [made, ms] = time(() => buildCopy(db, name, Number(need('copies')), base, Number(need('k'))))
  db.close()
  writeFileSync(resolve(need('out')), made.update)
  console.log(JSON.stringify({ k: Number(need('k')), blocks: made.blocks, places: made.places, ms: Math.round(ms), update: made.update.byteLength, memory: memory() }))
}

/**
 * A snapshot loaded in this fresh process: the load, the first write to
 * the sample block (which decodes what it touches), then a read of every
 * block, which is what a rebuild of the index from the document reads.
 */
function load(): void {
  if (AUTOMERGE.includes(need('document') as AutomergeName)) return loadAm()
  const name = need('document') as DocumentName
  const shape = SHAPES[name]
  const [block, node] = need('sample').split(':') as [string, string | undefined]
  const bytes = readFileSync(resolve(need('snapshot')))
  const base = memory()
  const [doc, loadMs] = time(() => loro.LoroDoc.fromSnapshot(bytes))
  doc.setPeerId(2)
  const loaded = memory()

  const [, firstWriteMs] = time(() => {
    if (shape.outline === 'tree') {
      const data = doc.getTree('outline').getNodeByID(node as `${number}@${number}`)!.data
      if (shape.text === 'text') {
        const t = data.get('text') as InstanceType<typeof loro.LoroText>
        t.insert(t.length, ' x')
      } else data.set('text', `${String(data.get('text') ?? '')} x`)
    } else {
      const blocks = doc.getMap('blocks')
      if (shape.fields === 'values') {
        const v = blocks.get(block) as Record<string, unknown>
        blocks.set(block, { ...v, text: `${String(v['text'] ?? '')} x` })
      } else {
        const m = blocks.get(block) as InstanceType<typeof loro.LoroMap>
        m.set('text', `${String(m.get('text') ?? '')} x`)
      }
    }
    doc.commit()
  })
  const written = memory()

  const [read, readAllMs] = time(() => {
    let n = 0
    if (shape.outline === 'tree') {
      for (const node of doc.getTree('outline').nodes()) {
        node.parent()
        node.fractionalIndex()
        node.data.toJSON()
        n++
      }
    } else {
      const blocks = doc.getMap('blocks')
      for (const k of blocks.keys()) {
        const v = blocks.get(k)
        if (v instanceof loro.LoroMap) v.toJSON()
        n++
      }
      const lists = doc.getMap('lists')
      for (const k of lists.keys()) (lists.get(k) as InstanceType<typeof loro.LoroMovableList>).toJSON()
    }
    return n
  })
  const readAll = memory()

  console.log(
    JSON.stringify({
      runtime: process.versions['electron'] !== undefined ? `electron ${process.versions['electron']}` : `node ${process.versions.node}`,
      loadMs,
      firstWriteMs,
      readAllMs,
      nodesRead: read,
      memory: { base, loaded, written, readAll },
    }),
  )
}

// --- run --------------------------------------------------------------------------

/** A step of this script in a process of its own, its JSON line back. */
function step(runtime: 'node' | 'electron', stepArgs: string[]): Record<string, unknown> {
  const script = resolve(here, 'measure.ts')
  const electron = resolve(desktop, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
  const [bin, env] =
    runtime === 'node'
      ? [process.execPath, { ...process.env }]
      : [electron, { ...process.env, ELECTRON_RUN_AS_NODE: '1' }]
  const r = spawnSync(bin, ['--expose-gc', '--max-old-space-size=8192', '--import', 'tsx', script, ...stepArgs], {
    cwd: desktop,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (r.status !== 0) throw new Error(`${stepArgs[0]} failed (${r.status ?? r.signal}):\n${r.stderr}`)
  const line = r.stdout.trim().split('\n').at(-1)!
  return JSON.parse(line) as Record<string, unknown>
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`

function run(): void {
  const workspace = resolve(need('workspace'))
  const label = need('label')
  const documents = (arg('documents') ?? 'rich,tree,lists,lean').split(',') as DocumentName[]
  const runs = Number(arg('runs') ?? 5)
  const copies = Number(arg('copies') ?? 1)
  const keep = resolve(arg('keep') ?? mkdtempSync(join(tmpdir(), 'aleph-crdt-')))
  mkdirSync(keep, { recursive: true })

  if (!existsSync(join(keep, 'index.db'))) {
    const made = step('node', ['index', '--workspace', workspace, '--out', keep])
    console.log(`index: ${String(made['blocks'])} blocks, loaded in ${String(made['loadMs'])} ms`)
  }
  mkdirSync(results, { recursive: true })

  for (const name of documents) {
    const am = AUTOMERGE.includes(name as unknown as AutomergeName)
    let built: Record<string, unknown>
    try {
      const earlier = join(results, `crdt-${label}-${name}.json`)
      built = args.includes('--reuse') && existsSync(earlier)
        ? ((JSON.parse(readFileSync(earlier, 'utf8')) as Record<string, unknown>)['built'] as Record<string, unknown>)
        : step('node', ['build', '--index', keep, '--document', name, '--out', keep, '--copies', String(copies)])
    } catch (e) {
      // A build that can't finish is a result: at a million, WASM's 4 GB.
      const failed = String((e as Error).message).split('\n').slice(0, 12).join('\n')
      writeFileSync(join(results, `crdt-${label}-${name}.json`), `${JSON.stringify({ label, document: name, shape: SHAPES[name], measuredAt: new Date().toISOString(), loro: '1.17.1', failed }, null, 2)}\n`)
      console.log(`${label} ${name}: the build failed\n${failed}`)
      continue
    }
    const sample = built['sample'] as { block: string; node: string | null }
    const sampleArg = sample.node === null ? sample.block : `${sample.block}:${sample.node}`
    const loads: Record<string, unknown>[] = []
    for (let i = 0; i < runs; i++) {
      loads.push(step('node', ['load', '--snapshot', join(keep, `${name}.snapshot`), '--document', name, '--sample', sampleArg]))
    }
    // Automerge has no shallow form.
    const shallowLoad = am ? null : step('node', ['load', '--snapshot', join(keep, `${name}.shallow`), '--document', name, '--sample', sampleArg])
    const electronLoad = step('electron', ['load', '--snapshot', join(keep, `${name}.snapshot`), '--document', name, '--sample', sampleArg])
    const out = { label, document: name, shape: am ? null : SHAPES[name], measuredAt: new Date().toISOString(), library: am ? '@automerge/automerge 3.5.0' : 'loro-crdt 1.17.1', built, loads, shallowLoad, electronLoad }
    writeFileSync(join(results, `crdt-${label}-${name}.json`), `${JSON.stringify(out, null, 2)}\n`)

    const size = built['size'] as Record<string, number>
    const mem = built['memory'] as { after: Memory }
    const ms = (k: string) => loads.map(l => l[k] as number)
    const loaded = loads.map(l => (l['memory'] as Record<string, Memory>)['loaded']!)
    const readAll = loads.map(l => (l['memory'] as Record<string, Memory>)['readAll']!)
    if (am) {
      const rss = (step: string) => median(loads.map(l => (l['memory'] as Record<string, Memory>)[step]!.rss - (l['memory'] as Record<string, Memory>)['base']!.rss))
      console.log(
        [
          `${label} ${name}: ${String(built['blocks'])} blocks, ${String(built['places'])} places`,
          `  build ${String(built['buildMs'])} ms, then resident ${mb(mem.after.rss)}`,
          `  saved ${mb(size['snapshot']!)} (zstd ${mb(size['snapshotZstd']!)})`,
          `  load ${median(ms('loadMs')).toFixed(1)} ms (worst ${Math.max(...ms('loadMs')).toFixed(1)}), first write ${median(ms('firstWriteMs')).toFixed(1)} ms, read every block ${median(ms('readAllMs')).toFixed(0)} ms`,
          `  resident over the base: loaded +${mb(rss('loaded'))}, written +${mb(rss('written'))}, every block read +${mb(rss('readAll'))}`,
          `  in Electron's Node, load ${(electronLoad['loadMs'] as number).toFixed(1)} ms`,
        ].join('\n'),
      )
      continue
    }
    console.log(
      [
        `${label} ${name}: ${String(built['blocks'])} blocks, ${String(built['places'])} places`,
        `  build ${String(built['buildMs'])} ms, then the main process's WASM ${mb(mem.after.wasm)}`,
        `  snapshot ${mb(size['snapshot']!)} (zstd ${mb(size['snapshotZstd']!)}), shallow ${mb(size['shallow']!)} (zstd ${mb(size['shallowZstd']!)})`,
        `  load ${median(ms('loadMs')).toFixed(1)} ms (worst ${Math.max(...ms('loadMs')).toFixed(1)}), first write ${median(ms('firstWriteMs')).toFixed(1)} ms, read every block ${median(ms('readAllMs')).toFixed(0)} ms`,
        `  memory loaded: WASM ${mb(median(loaded.map(m => m.wasm)))}, resident +${mb(median(loaded.map((m, i) => m.rss - (loads[i]!['memory'] as Record<string, Memory>)['base']!.rss)))}`,
        `  memory after reading every block: WASM ${mb(median(readAll.map(m => m.wasm)))}, resident ${mb(median(readAll.map(m => m.rss)))}`,
        `  shallow load ${(shallowLoad!['loadMs'] as number).toFixed(1)} ms; in Electron's Node, load ${(electronLoad['loadMs'] as number).toFixed(1)} ms, WASM ${mb((electronLoad['memory'] as Record<string, Memory>)['readAll']!.wasm)}`,
      ].join('\n'),
    )
  }
}

const swift = resolve(desktop, '../mobile/CRDTMeasure/.build/release/crdt-measure')

/** A snapshot loaded on Loro's native core `runs` times, through the Swift package's build for the Mac. */
function nativeLoads(snapshot: string, name: DocumentName, sampleArg: string, runs: number): Record<string, unknown>[] {
  const loads: Record<string, unknown>[] = []
  for (let i = 0; i < runs; i++) {
    const r = spawnSync(swift, ['load', snapshot, name, sampleArg], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    if (r.status !== 0) throw new Error(`native load failed (${r.status ?? r.signal}):\n${r.stderr}`)
    loads.push(JSON.parse(r.stdout.trim().split('\n').at(-1)!) as Record<string, unknown>)
  }
  return loads
}

function printNative(label: string, name: DocumentName, loads: Record<string, unknown>[]): void {
  const ms = (k: string) => loads.map(l => l[k] as number)
  const fp = (step: string) => median(loads.map(l => (l['memory'] as Record<string, { footprint: number }>)[step]!.footprint))
  console.log(
    `${label} ${name}, native: load ${median(ms('loadMs')).toFixed(1)} ms, first write ${median(ms('firstWriteMs')).toFixed(1)} ms, ` +
      `read every block ${median(ms('readAllMs')).toFixed(0)} ms; footprint from the start: loaded +${mb(fp('loaded') - fp('start'))}, ` +
      `written +${mb(fp('written') - fp('start'))}, every block read +${mb(fp('readAll') - fp('start'))}`,
  )
}

/**
 * Each document's snapshot loaded on Loro's native core, through the Swift
 * package's build for the Mac (`packages/mobile/CRDTMeasure`, `swift build
 * -c release`), `--runs` times, added to its results as `nativeLoads`.
 */
function native(): void {
  const label = need('label')
  const keep = resolve(need('keep'))
  const documents = (arg('documents') ?? 'rich,tree,lists,lean').split(',') as DocumentName[]
  const runs = Number(arg('runs') ?? 5)
  for (const name of documents) {
    const file = join(results, `crdt-${label}-${name}.json`)
    const out = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    const sample = (out['built'] as { sample: { block: string; node: string | null } }).sample
    const sampleArg = sample.node === null ? sample.block : `${sample.block}:${sample.node}`
    out['nativeLoads'] = nativeLoads(join(keep, `${name}.snapshot`), name, sampleArg, runs)
    writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`)
    printNative(label, name, out['nativeLoads'] as Record<string, unknown>[])
  }
}

/** A step that may fail, its failure kept as the result. */
function attempt(f: () => Record<string, unknown>): Record<string, unknown> {
  try {
    return f()
  } catch (e) {
    return { failed: String((e as Error).message).split('\n').slice(0, 8).join('\n') }
  }
}

/**
 * A million, built as WASM can't in one process: each document's 100,000
 * snapshot from `--from` (the folder `run` kept) is the base, copy 0; each
 * further copy is written onto it in a process of its own (`copy`); the
 * native core merges base and updates into one document and writes its
 * snapshots into `--out`. Then the loads, as `run` makes them, and on the
 * native core. The results go to `audit/results/crdt-<label>-<document>.json`.
 *
 *   pnpm crdt-measure grow --from <dir> --base-label 100k --out <dir> --label 1m [--copies 10] [--documents …] [--runs 5]
 */
function grow(): void {
  const from = resolve(need('from'))
  const baseLabel = need('base-label')
  const outDir = resolve(need('out'))
  const label = need('label')
  const copies = Number(arg('copies') ?? 10)
  const runs = Number(arg('runs') ?? 5)
  const documents = (arg('documents') ?? 'lean,lists,tree,rich').split(',') as DocumentName[]
  mkdirSync(outDir, { recursive: true })
  for (const name of documents) {
    const base = join(from, `${name}.snapshot`)
    const baseRun = JSON.parse(readFileSync(join(results, `crdt-${baseLabel}-${name}.json`), 'utf8')) as Record<string, unknown>
    const sample = (baseRun['built'] as { sample: { block: string; node: string | null } }).sample
    const sampleArg = sample.node === null ? sample.block : `${sample.block}:${sample.node}`

    const madeCopies: Record<string, unknown>[] = []
    const updates: string[] = []
    for (let k = 1; k < copies; k++) {
      const file = join(outDir, `${name}.u${k}`)
      madeCopies.push(step('node', ['copy', '--index', from, '--document', name, '--copies', String(copies), '--k', String(k), '--base', base, '--out', file]))
      updates.push(file)
    }
    const snapshot = join(outDir, `${name}.snapshot`)
    const shallow = join(outDir, `${name}.shallow`)
    const m = spawnSync(swift, ['merge', snapshot, shallow, base, ...updates], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    if (m.status !== 0) throw new Error(`merge failed (${m.status ?? m.signal}):\n${m.stderr}`)
    const merge = JSON.parse(m.stdout.trim().split('\n').at(-1)!) as Record<string, unknown>
    for (const u of updates) rmSync(u)
    const snap = readFileSync(snapshot)
    const shal = readFileSync(shallow)
    const size = {
      snapshot: snap.byteLength,
      snapshotGzip: gzipSync(snap).byteLength,
      snapshotZstd: zstdCompressSync(snap).byteLength,
      shallow: shal.byteLength,
      shallowGzip: gzipSync(shal).byteLength,
      shallowZstd: zstdCompressSync(shal).byteLength,
    }
    const built = { copies: madeCopies, merge, size, sample }

    const native = attempt(() => ({ loads: nativeLoads(snapshot, name, sampleArg, runs) }))
    const loads: Record<string, unknown>[] = []
    for (let i = 0; i < runs; i++) loads.push(attempt(() => step('node', ['load', '--snapshot', snapshot, '--document', name, '--sample', sampleArg])))
    const shallowLoad = attempt(() => step('node', ['load', '--snapshot', shallow, '--document', name, '--sample', sampleArg]))
    const electronLoad = attempt(() => step('electron', ['load', '--snapshot', snapshot, '--document', name, '--sample', sampleArg]))
    const out = { label, document: name, shape: SHAPES[name], measuredAt: new Date().toISOString(), loro: '1.17.1', built, nativeLoads: native['loads'] ?? native, loads, shallowLoad, electronLoad }
    writeFileSync(join(results, `crdt-${label}-${name}.json`), `${JSON.stringify(out, null, 2)}\n`)

    console.log(`${label} ${name}: merged ${String(merge['blocks'] ?? '')} in ${String(merge['mergeMs'])} ms, footprint ${mb(Number(merge['footprint']))}; snapshot ${mb(size.snapshot)} (zstd ${mb(size.snapshotZstd)}), shallow ${mb(size.shallow)} (zstd ${mb(size.shallowZstd)})`)
    if (native['loads'] !== undefined) printNative(label, name, native['loads'] as Record<string, unknown>[])
    else console.log(`  native: ${String(native['failed'])}`)
    const ok = loads.filter(l => l['failed'] === undefined)
    if (ok.length > 0) {
      const ms = (k: string) => ok.map(l => l[k] as number)
      const mem = (step: string) => median(ok.map(l => (l['memory'] as Record<string, Memory>)[step]!.wasm))
      console.log(`  WASM: load ${median(ms('loadMs')).toFixed(1)} ms, first write ${median(ms('firstWriteMs')).toFixed(1)} ms, read every block ${median(ms('readAllMs')).toFixed(0)} ms; WASM loaded ${mb(mem('loaded'))}, written ${mb(mem('written'))}, every block read ${mb(mem('readAll'))}`)
    }
    if (ok.length < loads.length) console.log(`  WASM: ${loads.length - ok.length} of ${loads.length} loads failed: ${String(loads.find(l => l['failed'] !== undefined)!['failed']).split('\n')[0]}`)
  }
}

/**
 * The results as tables, one row a document, for the ledger:
 *
 *   pnpm crdt-measure report 100k 1m
 */
function report(): void {
  const labels = args.slice(1)
  const files = readdirSync(results).filter(f => f.startsWith('crdt-') && f.endsWith('.json'))
  const pick = (r: Record<string, unknown>[], k: string) => r.filter(l => l['failed'] === undefined).map(l => l[k] as number)
  const fmt = (n: number | undefined, unit: string, digits = 0) => (n === undefined || Number.isNaN(n) ? '–' : `${n.toFixed(digits)} ${unit}`)
  for (const label of labels) {
    console.log(`\n${label}\n`)
    console.log('| Document | Snapshot (zstd) | Load | First write | Read every block | WASM loaded / read | Native loaded / read |')
    console.log('|---|---|---|---|---|---|---|')
    for (const f of files.filter(f => f.startsWith(`crdt-${label}-`)).sort()) {
      const r = JSON.parse(readFileSync(join(results, f), 'utf8')) as Record<string, unknown>
      const name = String(r['document'])
      if (r['failed'] !== undefined) {
        console.log(`| ${name} | the build failed: ${String(r['failed']).split('\n').find(l => l.includes('memory')) ?? ''} | | | | | |`)
        continue
      }
      const size = (r['built'] as { size: Record<string, number> }).size
      const loads = (r['loads'] as Record<string, unknown>[]) ?? []
      const wasm = (step: string) => median(loads.filter(l => l['failed'] === undefined).map(l => (l['memory'] as Record<string, Memory>)[step]!.wasm))
      const rss = (step: string) => median(loads.filter(l => l['failed'] === undefined).map(l => (l['memory'] as Record<string, Memory>)[step]!.rss - (l['memory'] as Record<string, Memory>)['base']!.rss))
      const native = Array.isArray(r['nativeLoads']) ? (r['nativeLoads'] as Record<string, unknown>[]) : []
      const fp = (step: string) => median(native.map(l => (l['memory'] as Record<string, { footprint: number }>)[step]!.footprint - (l['memory'] as Record<string, { footprint: number }>)['start']!.footprint))
      const am = name.startsWith('am-')
      const mem = am ? `+${mb(rss('loaded'))} / +${mb(rss('readAll'))} resident` : loads.some(l => l['failed'] === undefined) ? `${mb(wasm('loaded'))} / ${mb(wasm('readAll'))}` : 'failed'
      const nat = native.length > 0 ? `+${mb(fp('loaded'))} / +${mb(fp('readAll'))}` : '–'
      console.log(
        `| ${name} | ${mb(size['snapshot']!)} (${mb(size['snapshotZstd']!)}) | ${fmt(median(pick(loads, 'loadMs')), 'ms')} | ${fmt(median(pick(loads, 'firstWriteMs')), 'ms')} | ${fmt(median(pick(loads, 'readAllMs')), 'ms')} | ${mem} | ${nat} |`,
      )
    }
  }
}

if (command === 'index') index()
else if (command === 'build') build()
else if (command === 'load') load()
else if (command === 'run') run()
else if (command === 'native') native()
else if (command === 'copy') copy()
else if (command === 'grow') grow()
else if (command === 'report') report()
else {
  console.error('pnpm crdt-measure run --workspace <folder> --label <label> [--documents rich,tree,lists,lean] [--runs 5] [--keep <dir>]')
  process.exit(1)
}

// The phone's engine through its Swift host, against the Mac's libraries in
// Node (M6, docs/plans/m6-phone-peer.md, step 5). It runs the Loro port's
// conformance (`electron/main/phone-engine/conformance.ts`) twice: here,
// where `document/loro.ts` is loro-crdt 1.17.1, and in `aleph-engine-host`,
// where the same file reaches the Loro port over loro-swift 1.17.1. Each
// side then reads the bytes the other exported. It fails on the first
// answer that differs.
//
//   ALEPH_ENGINE_HOST=<path to aleph-engine-host> pnpm phone:host-test
//
// The host is built by `swift build --package-path packages/mobile/Engine`.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { conformance, conformanceImport, NUMBERS, type Case, type Run } from '../electron/main/phone-engine/conformance.js'
import { buildPhoneEngine } from './phone-engine.js'

const PHONE_ENGINE = resolve(import.meta.dirname, '../electron/main/phone-engine')

/**
 * The conformance as the phone's bundle runs it: the ports' globals first, as
 * the engine's entry has them, then `alephEngine.call('conformance')` for the
 * run and `alephEngine.call('import', blobs)` for the other side's bytes.
 * The entry is written to `dir`, which the caller removes.
 */
export async function buildConformance(dir: string): Promise<string> {
  const entry = join(dir, 'conformance-entry.ts')
  writeFileSync(
    entry,
    [
      `import ${JSON.stringify(join(PHONE_ENGINE, 'ports/globals.ts'))}`,
      `import { conformance, conformanceImport } from ${JSON.stringify(join(PHONE_ENGINE, 'conformance.ts'))}`,
      `globalThis.alephEngine = { call: (name: string, json: string) => JSON.stringify(name === 'import' ? conformanceImport(JSON.parse(json)) : conformance()) }`,
    ].join('\n'),
  )
  return (await buildPhoneEngine(entry)).code
}

/** The two sides' answers to one list of cases, as many as agree, and the first that doesn't. */
export function compare(node: readonly Case[], host: readonly Case[]): { equal: number; of: number; first: string | null } {
  const of = Math.max(node.length, host.length)
  let equal = 0
  let first: string | null = null
  for (let i = 0; i < of; i++) {
    const n = node[i]
    const h = host[i]
    if (h !== undefined && n?.name === h.name && JSON.stringify(n.value) === JSON.stringify(h.value)) {
      equal++
      continue
    }
    first ??= [
      `case ${String(i + 1)}, "${n?.name ?? h?.name ?? '?'}"${n?.name !== h?.name ? ` (the host's: "${h?.name ?? 'none'}")` : ''}:`,
      `  node: ${JSON.stringify(n?.value)}`,
      `  host: ${JSON.stringify(h?.value)}`,
    ].join('\n')
  }
  return { equal, of, first }
}

/** Each line the host answered: a call's answer, or `error<TAB>{…}` for a call that threw. */
function answers(stdout: string): unknown[] {
  return stdout
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      if (line.startsWith('error\t')) throw new Error(`the host threw: ${line.slice('error\t'.length)}`)
      return JSON.parse(line) as unknown
    })
}

async function main(): Promise<void> {
  const host = process.env['ALEPH_ENGINE_HOST']
  if (host === undefined || host === '') {
    console.error('phone:host-test: set ALEPH_ENGINE_HOST to the built aleph-engine-host (swift build --package-path packages/mobile/Engine)')
    process.exit(2)
  }
  const tmp = mkdtempSync(join(tmpdir(), 'aleph-phone-host-test-'))
  try {
    const bundle = join(tmp, 'conformance.js')
    writeFileSync(bundle, await buildConformance(tmp))
    for (const root of ['folder', 'data']) mkdirSync(join(tmp, root))

    const node: Run = conformance()
    const run = spawnSync(host, [bundle, join(tmp, 'folder'), join(tmp, 'data')], {
      input: `conformance\nimport\t${JSON.stringify(node.blobs)}\n`,
      encoding: 'utf8',
      maxBuffer: 64 << 20,
    })
    if (run.status !== 0) throw new Error(`the host exited with ${String(run.status)}: ${run.stderr}`)
    const [hostRun, hostImport] = answers(run.stdout) as [Run, Case[]]

    const parts = [
      { what: 'the run', ...compare(node.cases, hostRun.cases) },
      { what: "the host's bytes read here, and here's read on the host", ...compare(conformanceImport(hostRun.blobs), hostImport) },
      { what: "the host's bytes read here, and here's own", ...compare(conformanceImport(node.blobs), conformanceImport(hostRun.blobs)) },
    ]
    const blobs = Object.keys(node.blobs)
    const alike = blobs.filter((name) => node.blobs[name] === hostRun.blobs[name]).length
    console.log(
      `bytes: ${String(alike)} of ${String(blobs.length)} exports byte for byte alike (the others are compared by what they hold, since Loro writes a map's keys in an order of its own)`,
    )
    // Numbers alone export to the same bytes on both sides, so a whole number written as an integer on
    // one and a double on the other shows here, which reading the values back can't show.
    const numbers = node.blobs[NUMBERS] === hostRun.blobs[NUMBERS] ? 1 : 0
    parts.push({
      what: 'the bytes of numbers alone',
      equal: numbers,
      of: 1,
      first: numbers === 1 ? null : `node: ${String(node.blobs[NUMBERS])}\nhost: ${String(hostRun.blobs[NUMBERS])}`,
    })
    const equal = parts.reduce((sum, p) => sum + p.equal, 0)
    const of = parts.reduce((sum, p) => sum + p.of, 0)
    console.log(`conformance: ${String(equal)} of ${String(of)} equal`)
    const failed = parts.find((p) => p.first !== null)
    if (failed?.first != null) {
      console.error(`first difference, in ${failed.what}:\n${failed.first}`)
      process.exit(1)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()

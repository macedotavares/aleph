// The phone's engine through its Swift host, against the Mac's libraries in
// Node (M6, docs/plans/m6-phone-peer.md, steps 5 and 8). First it runs the
// Loro port's conformance (`electron/main/phone-engine/conformance.ts`)
// twice: here, where `document/loro.ts` is loro-crdt 1.17.1, and in
// `aleph-engine-host`, where the same file reaches the Loro port over
// loro-swift 1.17.1. Each side then reads the bytes the other exported. It
// fails on the first answer that differs.
//
// Then the host runs the phone's engine bundle over a workspace folder the
// Mac's code makes: it joins it, and takes what the Mac writes next, as the
// first two cases of `phone-engine/devices-phone.test.ts` do in one process.
// After each, the host's `index.db` is read here and held to the Mac's.
//
//   ALEPH_ENGINE_HOST=<path to aleph-engine-host> pnpm phone:host-test
//
// The host is built by `swift build --package-path packages/mobile/Engine`.

import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import Sqlite from 'better-sqlite3'
import type { PhoneCall, PhoneState, PhoneStep } from '@aleph/shared'
import { DB_FILENAME } from '../electron/main/db/index.js'
import { differences, indexState } from '../electron/main/document/test-support.js'
import { conformance, conformanceImport, NUMBERS, type Case, type Run } from '../electron/main/phone-engine/conformance.js'
import { updateBlock } from '../electron/main/services/block-edits.js'
import { settled, withDevices, type Device } from '../test-support/devices.js'
import { nodesApart, phoneAsk } from '../test-support/phone-session.js'
import { PROJECT } from '../test-support/writer-workspace.js'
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

/** The Loro port held to loro-crdt: true when every answer is equal, else the first that differs is printed. */
async function conforms(host: string, tmp: string): Promise<boolean> {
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
  if (failed?.first == null) return true
  console.error(`first difference, in ${failed.what}:\n${failed.first}`)
  return false
}

/** The most steps a call's work may take before the script gives up on it. */
const STEPS = 1000

/** A host left running, a call a line in and an answer a line out, so the Mac can write between two calls. */
function runningHost(host: string, args: readonly string[]) {
  const child = spawn(host, args)
  let log = ''
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    log += text
  })
  // A write to a host that has ended fails here, and the answer that never comes says why.
  child.stdin.on('error', () => {})
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  return {
    /** What the engine logged, for a failure's message. */
    log: () => log,
    async call<T>(name: PhoneCall, ask: unknown = null): Promise<T> {
      child.stdin.write(`${name}\t${JSON.stringify(ask)}\n`)
      const line = await lines.next()
      if (line.done === true) throw new Error(`the host ended before it answered ${name}:\n${log}`)
      const [answer] = answers(line.value)
      return answer as T
    },
    /** Lets the host end, which closes what it holds. */
    async end(): Promise<void> {
      if (child.exitCode !== null || child.signalCode !== null) return
      child.stdin.end()
      await once(child, 'exit')
    },
  }
}

type RunningHost = ReturnType<typeof runningHost>

/** Steps the host while its state says more waits, as the phone's app does, to `ready`; the nodes the steps named. */
async function stepped(phone: RunningHost, from: PhoneState): Promise<string[]> {
  const changed = new Set<string>()
  let state = from
  for (let steps = 0; state.more; steps++) {
    if (steps === STEPS) throw new Error(`the host still says more waits after ${String(STEPS)} steps:\n${phone.log()}`)
    const step = await phone.call<PhoneStep>('step')
    for (const id of step.changed) changed.add(id)
    state = step.state
  }
  if (state.phase !== 'ready') throw new Error(`the host's session is ${state.phase}, not ready: ${state.failure ?? 'no failure given'}\n${phone.log()}`)
  return [...changed]
}

/** How the host's index in `data` reads otherwise than the Mac's, table by table and as the document holds it; empty when alike. */
function hostApart(data: string, mac: Device): string[] {
  const index = new Sqlite(join(data, DB_FILENAME), { readonly: true })
  try {
    return [...nodesApart(index, mac.ctx.db), ...differences(indexState(index), indexState(mac.ctx.db))]
  } finally {
    index.close()
  }
}

/** `what: equal`, or how many differences there are and the first of them. */
function report(what: string, apart: readonly string[]): boolean {
  if (apart.length === 0) {
    console.log(`${what}: equal`)
    return true
  }
  console.error(`${what}: ${String(apart.length)} differences between the host's index and the Mac's, the first of them:\n${apart.slice(0, 10).join('\n')}`)
  return false
}

/** The join and then the take through the host; true when both leave its index as the Mac's. */
async function joinsAndTakes(host: string, tmp: string): Promise<boolean> {
  const bundle = join(tmp, 'engine.js')
  writeFileSync(bundle, (await buildPhoneEngine()).code)
  const data = join(tmp, 'phone')
  mkdirSync(data)
  let equal = false
  await withDevices(async (mac) => {
    const folder = mac.doc.folder.folder
    const phone = runningHost(host, [bundle, folder, data])
    try {
      await stepped(phone, await phone.call<PhoneState>('open', phoneAsk(folder, data)))
      if (!report('join', hostApart(data, mac))) return
      updateBlock(mac.ctx, PROJECT, 'The project, renamed on the Mac', null)
      settled(mac)
      const changed = await stepped(phone, await phone.call<PhoneState>('folderChanged'))
      const unnamed = changed.includes(PROJECT) ? [] : [`changed: the steps named ${JSON.stringify(changed)}, and not the edited block ${PROJECT}`]
      equal = report('take', [...unnamed, ...hostApart(data, mac)])
      await phone.call('close')
    } finally {
      await phone.end()
    }
  })
  return equal
}

async function main(): Promise<void> {
  const host = process.env['ALEPH_ENGINE_HOST']
  if (host === undefined || host === '') {
    console.error('phone:host-test: set ALEPH_ENGINE_HOST to the built aleph-engine-host (swift build --package-path packages/mobile/Engine)')
    process.exit(2)
  }
  const tmp = mkdtempSync(join(tmpdir(), 'aleph-phone-host-test-'))
  try {
    // The second runs once the first agrees: a Loro port that differs would only say so again.
    if (!(await conforms(host, tmp)) || !(await joinsAndTakes(host, tmp))) process.exitCode = 1
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()

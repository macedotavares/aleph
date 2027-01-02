// The instance the desktop's tests publish to (the N4 plan's §4.13): N3's own
// bundle, one file, run as a child process on a free port with a data folder of
// its own. The desktop imports nothing from `packages/api`. It follows
// `packages/api/src/bundle.test.ts`. The child is stopped by its pid, and both
// folders are removed by `stop`.

import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

const API = path.resolve(import.meta.dirname, '../../api')
/** How long a started instance has to answer. */
const START_MS = 10_000

export interface ScratchOptions {
  registration?: 'open' | 'listed'
  /** The keys a `listed` instance gives handles to. */
  keys?: string[]
  maxRequestBytes?: number
  maxItemsPerWrite?: number
  /** The instance runs the relay of shared nodes too, by the rule it ships with: whoever holds a handle here shares nodes on it, with anyone they let in. */
  relay?: boolean
  /** How long that relay holds each message it sends, for a measure. */
  relayDelayMs?: number
  /** For `restart`: empties the data folder first, so the instance starts with nothing. */
  wipe?: boolean
  /**
   * The domain the instance is served at, such as a proxy's in front of it, which
   * its claims, cards and pages name. Left out, it is the instance's own
   * `localhost:<port>`. Only the start reads it, and a restart keeps it.
   */
  domain?: string
}

export interface ScratchInstance {
  /** The domain the instance is served at, which its documents name. */
  domain: string
  /** The instance's own address on this computer, which takes the writes. */
  origin: string
  /** The folder that holds its databases. */
  data: string
  pid(): number | undefined
  /** Runs an order typed on the server (packages/api/SELF-HOSTING.md, The operator), and answers what it printed. Throws for one that is refused. */
  order(...words: string[]): string
  /** Stops the instance and starts it again on the same port and data, with other options. */
  restart(options: ScratchOptions): Promise<void>
  /** Stops the instance and keeps its data and its port, for a test of an instance that doesn't answer: `restart` starts it again. */
  halt(): Promise<void>
  stop(): Promise<void>
}

/** The bundle, made once for all the instances a process has running, and how many use it. */
let bundle: { folder: string; users: number } | undefined

function takeBundle(): string {
  if (bundle === undefined) {
    const folder = mkdtempSync(path.join(tmpdir(), 'aleph-bundle-'))
    try {
      execFileSync(process.execPath, ['scripts/bundle.mjs', path.join(folder, 'instance.mjs')], { cwd: API })
    } catch (error) {
      rmSync(folder, { recursive: true, force: true })
      throw error
    }
    bundle = { folder, users: 0 }
  }
  bundle.users += 1
  return bundle.folder
}

function leaveBundle(): void {
  if (bundle === undefined) return
  bundle.users -= 1
  if (bundle.users > 0) return
  rmSync(bundle.folder, { recursive: true, force: true })
  bundle = undefined
}

/** A port nothing listens on now, for the instance to take. */
async function freePort(): Promise<number> {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address() as AddressInfo
  probe.close()
  await once(probe, 'close')
  return port
}

/** Stops the instance by its pid, and waits until it has ended. */
async function end(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return
  const ended = once(child, 'exit')
  child.kill('SIGTERM')
  await ended
}

/** The instance's variables. `served` is the domain it is served at, its own address when left out. */
function envOf(data: string, port: number, options: ScratchOptions, served = `localhost:${port}`): Record<string, string> {
  const origin = `http://localhost:${port}`
  return {
    PORT: String(port),
    HOST: '127.0.0.1',
    ALEPH_PUBLIC_ORIGIN: `http://${served}`,
    ALEPH_DATA_DIR: data,
    ALEPH_SOURCE_URL: `${origin}/source`,
    // A variable set to nothing counts as not set, so an option left out takes the instance's own.
    ALEPH_MAX_REQUEST_BYTES: String(options.maxRequestBytes ?? ''),
    ALEPH_MAX_ITEMS_PER_WRITE: String(options.maxItemsPerWrite ?? ''),
    ALEPH_RELAY: options.relay === true ? 'on' : 'off',
    ALEPH_RELAY_DELAY_MS: String(options.relayDelayMs ?? ''),
  }
}

/** Starts the bundle and waits for `/health`, failing with what the instance printed when it never answers. */
async function run(folder: string, data: string, port: number, served: string, options: ScratchOptions): Promise<ChildProcess> {
  const origin = `http://localhost:${port}`
  const env = envOf(data, port, options, served)
  const file = path.join(folder, 'instance.mjs')
  // Who may take a handle is the operator's to say, by an order typed on the server.
  const orders = [['set', 'handles', options.registration ?? 'listed'], ...(options.keys === undefined ? [] : [['list', 'handles', ...options.keys]])]
  for (const words of orders) execFileSync(process.execPath, [file, ...words], { cwd: folder, env })
  const child = spawn(process.execPath, [file], { cwd: folder, env })
  let printed = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text: Buffer) => (printed += text.toString()))

  const until = performance.now() + START_MS
  while (performance.now() < until && child.exitCode === null) {
    // why: a refused connection is what a server that hasn't begun to listen answers.
    const answer = await fetch(`${origin}/health`).catch(() => undefined)
    if (answer?.ok === true) return child
    await pause(50)
  }
  await end(child)
  throw new Error(`The scratch instance didn't answer within ${START_MS} ms:\n${printed}`)
}

/** Starts an instance of its own. Its caller stops it, with `stop`. */
export async function startScratchInstance(options: ScratchOptions = {}): Promise<ScratchInstance> {
  const folder = takeBundle()
  const data = mkdtempSync(path.join(tmpdir(), 'aleph-instance-'))
  const remove = (): void => {
    rmSync(data, { recursive: true, force: true })
    leaveBundle()
  }
  let port: number
  let served: string
  let child: ChildProcess
  try {
    port = await freePort()
    served = options.domain ?? `localhost:${port}`
    child = await run(folder, data, port, served, options)
  } catch (error) {
    remove()
    throw error
  }
  let stopped = false
  return {
    domain: served,
    origin: `http://localhost:${port}`,
    data,
    pid: () => child.pid,
    async restart(next): Promise<void> {
      await end(child)
      if (next.wipe === true) {
        rmSync(data, { recursive: true, force: true })
        mkdirSync(data)
      }
      child = await run(folder, data, port, served, next)
    },
    order: (...words) =>
      execFileSync(process.execPath, [path.join(folder, 'instance.mjs'), ...words], { cwd: folder, env: envOf(data, port, {}, served), encoding: 'utf8' }),
    async halt(): Promise<void> {
      await end(child)
    },
    async stop(): Promise<void> {
      if (stopped) return
      stopped = true
      await end(child)
      remove()
    },
  }
}

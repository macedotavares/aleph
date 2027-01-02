// The file that runs in production (the N3 plan's D28): the bundle is made, started on its own
// in a folder with no `node_modules`, asked who it is and stopped, and it refuses to start
// without its address. Every value is invented.

import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
import { afterAll, beforeAll, expect, it } from 'vitest'

const PACKAGE = path.resolve(import.meta.dirname, '..')
/** How long the started file has to answer. */
const START_MS = 10_000

const folder = mkdtempSync(path.join(tmpdir(), 'aleph-bundle-'))
const bundle = path.join(folder, 'instance.mjs')
let running: ChildProcess | undefined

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
async function stop(): Promise<void> {
  if (running?.exitCode !== null || running.signalCode !== null) return
  const ended = once(running, 'exit')
  running.kill('SIGTERM')
  await ended
}

/** Waits for `/health` at `origin`, and fails with what the instance printed when it never answers. */
async function healthy(origin: string, printed: () => string): Promise<void> {
  const until = performance.now() + START_MS
  while (performance.now() < until) {
    // why: a refused connection is what a server that hasn't begun to listen answers.
    const answer = await fetch(`${origin}/health`).catch(() => undefined)
    if (answer?.ok === true) return
    await pause(50)
  }
  throw new Error(`The instance didn't answer within ${START_MS} ms:\n${printed()}`)
}

beforeAll(() => {
  execFileSync(process.execPath, ['scripts/bundle.mjs', bundle], { cwd: PACKAGE })
})

afterAll(async () => {
  await stop()
  rmSync(folder, { recursive: true, force: true })
})

it(
  'starts from the one file and says which domain it serves',
  async () => {
    const port = await freePort()
    const origin = `http://127.0.0.1:${port}`
    let printed = ''
    const env = {
      PORT: String(port),
      HOST: '127.0.0.1',
      ALEPH_PUBLIC_ORIGIN: `http://localhost:${port}`,
      ALEPH_DATA_DIR: path.join(folder, 'data'),
      ALEPH_SOURCE_URL: 'https://example.org/source',
      ALEPH_RELAY: 'on',
    }
    running = spawn(process.execPath, [bundle], { cwd: folder, env })
    for (const stream of [running.stdout, running.stderr]) stream?.on('data', (text: Buffer) => (printed += text.toString()))

    await healthy(origin, () => printed)
    const answer = await fetch(`${origin}/v1/instance`)

    expect(await answer.json()).toMatchObject({ domain: `localhost:${port}` })

    // The operator's orders, given to the same file while the instance runs.
    const order = (...words: string[]) => spawnSync(process.execPath, [bundle, ...words], { cwd: folder, env, encoding: 'utf8', timeout: START_MS })
    expect(order('takedowns')).toMatchObject({ status: 0, stdout: 'Nothing is down.\n' })
    const refused = order('takedown', `http://localhost:${port}/@ana/node`, '--reason', 'It lists where people live.')
    expect(refused).toMatchObject({ status: 1, stderr: `Nobody on localhost:${port} goes by @ana.\n` })
    expect(order('back-up')).toMatchObject({ status: 0, stderr: '' })
    const copies = path.join(folder, 'data', 'backup')
    expect(readdirSync(copies).sort()).toEqual(['instance.db', 'relay.db'])
    for (const [name, table] of Object.entries({ 'instance.db': 'blocks', 'relay.db': 'rooms' })) {
      const copy = new DatabaseSync(path.join(copies, name), { readOnly: true })
      expect(copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toContainEqual({ name: table })
      copy.close()
    }
    // An order typed while it runs holds from the next request.
    const told = async () => ((await (await fetch(`${origin}/v1/instance`)).json()) as { registration: string }).registration
    expect(await told()).toBe('listed')
    const opened = spawnSync(process.execPath, [bundle, 'set', 'handles', 'open'], { cwd: folder, env, encoding: 'utf8', timeout: START_MS })
    expect([opened.status, opened.stderr]).toEqual([0, ''])
    expect(await told()).toBe('open')
    expect(printed).toMatch(/with the code [0-9a-f]{32}\./)
    await stop()
  },
  2 * START_MS,
)

it('refuses to start while the environment holds a setting that moved, and still takes the order that carries it over', () => {
  const env = {
    ALEPH_PUBLIC_ORIGIN: 'http://localhost:3001',
    ALEPH_DATA_DIR: path.join(folder, 'moved'),
    ALEPH_SOURCE_URL: 'https://example.org/source',
    ALEPH_REGISTRATION_KEYS: 'a'.repeat(64),
  }
  const run = (...words: string[]) => spawnSync(process.execPath, [bundle, ...words], { cwd: folder, env, encoding: 'utf8', timeout: START_MS })
  const started = run()
  expect(started.status).toBe(1)
  expect(started.stderr).toContain('ALEPH_REGISTRATION_KEYS does nothing here any more.')
  expect(started.stderr).not.toContain('a'.repeat(64))
  const listed = run('list', 'handles', env.ALEPH_REGISTRATION_KEYS)
  expect(listed.status).toBe(0)
  expect(listed.stdout).toContain('keys listed for handles: 1')
})

it('refuses to start without its public address, and names the variable', () => {
  const run = spawnSync(process.execPath, [bundle], {
    cwd: folder,
    env: { ALEPH_DATA_DIR: path.join(folder, 'refused'), ALEPH_SOURCE_URL: 'https://example.org/source' },
    encoding: 'utf8',
    timeout: START_MS,
  })

  expect(run.status).toBe(1)
  expect(run.stderr).toContain("ALEPH_PUBLIC_ORIGIN isn't set.")
})

// The operator's copy of `relay.db` (backlog #2403): made while the relay holds the file and
// goes on writing, opened by another process's rules, and never half there. Every value is
// invented.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, expect, it } from 'vitest'
import { answerBackUps, askForBackUp, copyOf } from './backup.js'
import { openRelayStore } from './store.js'
import { ana, tripPlan } from './test-support/parties.js'
import { AT, NODE, startTestRelay } from './test-support/relay.js'

const PACKAGE = path.resolve(import.meta.dirname, '..')
const root = mkdtempSync(path.join(tmpdir(), 'aleph-relay-'))
const room = tripPlan.key
const at = new Date(AT).toISOString()

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const record = { author: ana.key, device: ana.key, epoch: 0, envelope: new Uint8Array(200).fill(1), sealed: new Uint8Array(4000).fill(2) }

/** A relay's store in a folder of its own that holds `records` records, and answers back-up orders. */
async function relayWith(name: string, records: number) {
  const folder = path.join(root, name)
  const file = path.join(folder, 'relay.db')
  const store = openRelayStore(file)
  store.addRoom(room, ana.key, NODE, at)
  const put = (count: number): void => {
    for (let i = 0; i < count; i++) store.transaction(() => store.putRecord(room, record, at))
  }
  put(records)
  const lines: string[] = []
  const backUps = await answerBackUps(file, store.copyTo, (line) => lines.push(line))
  return {
    folder,
    file,
    store,
    put,
    lines,
    async close() {
      await backUps.close()
      store.close()
    },
  }
}

/** The records a database holds, with SQLite's own check of it and the count its room keeps. */
function readBack(file: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  const held = {
    check: db.prepare('PRAGMA integrity_check').get()?.['integrity_check'],
    records: Number(db.prepare('SELECT count(*) AS n FROM records').get()?.['n']),
    counted: Number(db.prepare('SELECT records FROM rooms').get()?.['records']),
  }
  db.close()
  return held
}

it('makes a copy that opens while the relay holds the original, which no one else can read', async () => {
  const relay = await relayWith('copy', 20)
  expect(() => readBack(relay.file)).toThrow('database is locked')
  const copy = await askForBackUp(relay.folder)
  expect(copy).toBe(copyOf(relay.file))
  expect(readBack(copy)).toEqual({ check: 'ok', records: 20, counted: 20 })
  expect(readdirSync(path.dirname(copy))).toEqual(['relay.db'])
  expect(relay.lines).toEqual([`relay.db was copied to ${copy}`])

  // The relay keeps its lock and its writes, and the next copy takes the place of this one.
  relay.put(5)
  expect(() => readBack(relay.file)).toThrow('database is locked')
  expect(readBack(await askForBackUp(relay.folder))).toMatchObject({ records: 25 })
  await relay.close()
})

it('makes a sound copy while records arrive, and one relay starts from it', async () => {
  const relay = await relayWith('busy', 1500)
  const copy = { made: false }
  const asked = askForBackUp(relay.folder).finally(() => (copy.made = true))
  let arrived = 0
  while (!copy.made) {
    relay.put(1)
    arrived += 1
    await new Promise((done) => setImmediate(done))
  }
  const held = readBack(await asked)
  expect(arrived).toBeGreaterThan(1)
  expect(held.check).toBe('ok')
  expect(held.counted).toBe(held.records)
  expect(held.records).toBeGreaterThanOrEqual(1500)
  await relay.close()

  const restored = await startTestRelay({ file: copyOf(relay.file) })
  expect(restored.store.records(room, 0)).toHaveLength(held.records)
  await restored.close()
})

it('says why there is no copy, and keeps the one before', async () => {
  const relay = await relayWith('refused', 3)
  const copy = await askForBackUp(relay.folder)
  mkdirSync(`${copy}.part`)
  await expect(askForBackUp(relay.folder)).rejects.toThrow('relay.db could not be copied')
  expect(readBack(copy)).toMatchObject({ records: 3 })
  rmSync(`${copy}.part`, { recursive: true })
  await relay.close()
  await expect(askForBackUp(relay.folder)).rejects.toThrow(`No relay answers on ${relay.folder}`)
})

it('takes over the socket a stopped relay left, and runs without one where none can be opened', async () => {
  const folder = path.join(root, 'left')
  mkdirSync(folder)
  writeFileSync(path.join(folder, 'relay.sock'), '')
  const relay = await relayWith('left', 1)
  expect(readBack(await askForBackUp(folder))).toMatchObject({ records: 1 })
  await relay.close()

  const long = await relayWith('a'.repeat(120), 1)
  expect(long.lines).toEqual([expect.stringContaining("back-up won't work")])
  await long.close()
})

it('is the relay’s own order, which fails when no relay runs', () => {
  const folder = path.join(root, 'nobody')
  const run = spawnSync(path.join(PACKAGE, 'node_modules/.bin/tsx'), ['src/index.ts', 'back-up'], {
    cwd: PACKAGE,
    env: { ...process.env, ALEPH_DATA_DIR: folder, ALEPH_RELAY_OPEN: 'open' },
    encoding: 'utf8',
    timeout: 20_000,
  })
  expect(run.status).toBe(1)
  expect(run.stderr).toContain(`No relay answers on ${folder}`)
})

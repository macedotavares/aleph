// What the relay keeps on disk (D37, D38): a restart on the same folder serves the same records,
// presence reaches no table, a second process on the folder is refused, a folder inside a
// workspace is refused, and `relay.db`'s migrations. Every value is invented.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it } from 'vitest'
import { migrateRelay, RELAY_DB_VERSION } from './db/migrations/index.js'
import { openRelayStore } from './store.js'
import { anaDesktop, beaLaptop, tripPlan } from './test-support/parties.js'
import { connect, grantOf, nextId, openOf, recordOf, startTestRelay } from './test-support/relay.js'

const room = tripPlan.key
const PACKAGE = path.resolve(import.meta.dirname, '..')
const root = mkdtempSync(path.join(tmpdir(), 'aleph-relay-'))

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

/** A new folder for one test's `relay.db`. */
const folderFor = (name: string): string => {
  const folder = path.join(root, name)
  mkdirSync(folder, { recursive: true })
  return folder
}
const records = (messages: Array<{ type: string }>) => messages.filter((m) => m.type === 'record')

describe('the relay on disk', () => {
  it('serves the same records after a restart on the same folder', async () => {
    const file = path.join(folderFor('restart'), 'relay.db')
    const first = await startTestRelay({ file })
    const ana = await connect(first, anaDesktop)
    await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })
    for (const text of ['Book the ferry', 'Pack the maps']) await ana.ask(recordOf(anaDesktop, new TextEncoder().encode(text)))
    ana.send({ type: 'follow', room, control: 0, record: 0 })
    const before = await ana.drain()
    ana.close()
    await first.close()

    const second = await startTestRelay({ file })
    const again = await connect(second, anaDesktop)
    again.send({ type: 'follow', room, control: 0, record: 0 })
    const after = await again.drain()
    expect(records(after)).toHaveLength(2)
    expect(records(after)).toEqual(records(before))
    expect(after.filter((m) => m.type === 'control')).toEqual(before.filter((m) => m.type === 'control'))
    expect(await again.ask(recordOf(anaDesktop, new TextEncoder().encode('Call the harbour office')))).toMatchObject({ type: 'ack', n: 3 })
    again.close()
    await second.close()
  })

  it('passes presence on and keeps it in no table', async () => {
    const file = path.join(folderFor('presence'), 'relay.db')
    const relay = await startTestRelay({ file })
    const ana = await connect(relay, anaDesktop)
    await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })
    await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaLaptop.person, 'edit') })
    const bea = await connect(relay, beaLaptop)
    ana.send({ type: 'follow', room, control: 2, record: 0 })
    bea.send({ type: 'follow', room, control: 2, record: 0 })
    await ana.drain()
    await bea.drain()
    const marker = Buffer.from('presence of a caret in the row Book the ferry').toString('base64')
    ana.send({ type: 'presence', room, epoch: 0, bytes: marker })
    expect(await bea.next('presence')).toMatchObject({ device: anaDesktop.key, bytes: marker })
    ana.close()
    bea.close()
    await relay.close()

    const db = new DatabaseSync(file, { readOnly: true })
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    expect(tables.map((table) => table.name).sort()).toEqual(['answers', 'checkpoints', 'control', 'knocks', 'records', 'rooms', 'wraps'])
    const needle = Buffer.from(marker, 'base64')
    for (const { name } of tables) {
      // why: the test reads every row of a table it names from sqlite_master, a name no one typed.
      const rows = db.prepare(`SELECT * FROM "${name}"`).all()
      for (const row of rows)
        for (const value of Object.values(row)) expect(Buffer.from(value instanceof Uint8Array ? value : String(value)).includes(needle)).toBe(false)
    }
    expect(db.prepare('SELECT count(*) AS n FROM records').get()?.['n']).toBe(0)
    db.close()
  })

  it('refuses a second relay on the folder, in this process and in another', async () => {
    const folder = folderFor('second')
    const file = path.join(folder, 'relay.db')
    const relay = await startTestRelay({ file })
    expect(() => openRelayStore(file)).toThrow('Another relay is running on')
    const other = spawnSync(path.join(PACKAGE, 'node_modules/.bin/tsx'), ['src/index.ts'], {
      cwd: PACKAGE,
      env: { ...process.env, PORT: '0', ALEPH_DATA_DIR: folder, ALEPH_RELAY_OPEN: 'open' },
      encoding: 'utf8',
      timeout: 20_000,
    })
    expect(other.status).toBe(1)
    expect(other.stderr).toContain('Another relay is running on')
    await relay.close()
    openRelayStore(file).close()
  })

  it('refuses a folder in a workspace, at any depth and through a link, and makes nothing there', () => {
    const workspace = folderFor('workspace')
    writeFileSync(path.join(workspace, 'home.org'), '* Home\n')
    const deep = path.join(workspace, 'projects', 'relay')
    expect(() => openRelayStore(path.join(deep, 'relay.db'))).toThrow('is therefore a workspace')
    symlinkSync(workspace, path.join(root, 'linked'))
    expect(() => openRelayStore(path.join(root, 'linked', 'data', 'relay.db'))).toThrow('is therefore a workspace')
    expect(spawnSync('ls', [workspace], { encoding: 'utf8' }).stdout.trim()).toBe('home.org')
  })
})

describe('relay.db’s migrations', () => {
  it('give a new file the six tables at this build’s version, and change nothing when they run again', () => {
    const db = new DatabaseSync(':memory:')
    migrateRelay(db)
    const schema = db.prepare('SELECT sql FROM sqlite_master ORDER BY name').all()
    migrateRelay(db)
    expect(db.prepare('SELECT sql FROM sqlite_master ORDER BY name').all()).toEqual(schema)
    expect(db.prepare('PRAGMA user_version').get()?.['user_version']).toBe(RELAY_DB_VERSION)
  })

  it('refuse a file a newer relay wrote, and leave another program’s file as it is', () => {
    const newer = new DatabaseSync(':memory:')
    migrateRelay(newer)
    newer.exec(`PRAGMA user_version = ${RELAY_DB_VERSION + 1}`)
    expect(() => {
      migrateRelay(newer)
    }).toThrow('which a newer relay wrote')
    const other = new DatabaseSync(':memory:')
    other.exec('CREATE TABLE notes (text TEXT)')
    expect(() => {
      migrateRelay(other)
    }).toThrow("not a relay's")
  })
})

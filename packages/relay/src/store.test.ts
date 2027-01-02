// What the relay keeps on disk (D37, D38): a restart on the same folder serves the same records,
// presence reaches no table, a second process on the folder is refused, a folder inside a
// workspace is refused, and `relay.db`'s migrations. Every value is invented.

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it } from 'vitest'
import { migrateRelay, RELAY_DB_VERSION } from './db/migrations/index.js'
import { openRelayStore } from './store.js'
import { ana as anaPerson, anaDesktop, anaLaptop, beaLaptop, tripPlan } from './test-support/parties.js'
import { followOf, connect, grantOf, nextId, openOf, ownerWrapOf, recordOf, startTestRelay } from './test-support/relay.js'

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
    ana.send(followOf(0, 0))
    const before = await ana.drain()
    ana.close()
    await first.close()

    const second = await startTestRelay({ file })
    const again = await connect(second, anaDesktop)
    again.send(followOf(0, 0))
    const after = await again.drain()
    expect(records(after)).toHaveLength(2)
    expect(records(after)).toEqual(records(before))
    expect(after.filter((m) => m.type === 'control')).toEqual(before.filter((m) => m.type === 'control'))
    expect(await again.ask(recordOf(anaDesktop, new TextEncoder().encode('Call the harbour office')))).toMatchObject({ type: 'ack', n: 3 })
    again.close()
    await second.close()
  })

  it('keeps the owner wraps over a restart, and holds of each only its room, the key it is for, its kind, its time and the signed box', async () => {
    const file = path.join(folderFor('owner-wraps'), 'relay.db')
    const first = await startTestRelay({ file })
    const ana = await connect(first, anaDesktop)
    await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })
    const forAna = ownerWrapOf(anaPerson.key, 'person')
    const forLaptop = ownerWrapOf(anaLaptop.key, 'device')
    expect(await ana.ask(forAna)).toMatchObject({ type: 'ack' })
    expect(await ana.ask(forLaptop)).toMatchObject({ type: 'ack' })
    ana.close()
    await first.close()

    // What the operator of a relay can read of them, in the file itself.
    const db = new DatabaseSync(file, { readOnly: true })
    const rows = db.prepare('SELECT * FROM owner_wraps ORDER BY kind DESC').all() as Array<Record<string, unknown>>
    db.close()
    expect(rows.map((row) => Object.keys(row).sort())).toEqual(Array(2).fill(['document', 'kind', 'received_at', 'recipient', 'room']))
    expect(rows.map((row) => [row['room'], row['recipient'], row['kind']])).toEqual([
      [room, anaPerson.key, 'person'],
      [room, anaLaptop.key, 'device'],
    ])
    const documents = rows.map((row) => JSON.parse(Buffer.from(row['document'] as Uint8Array).toString('utf8')) as Record<string, unknown>)
    expect(documents).toEqual([forAna.wrap, forLaptop.wrap])
    expect(documents.map((document) => Object.keys(document).sort())).toEqual(
      Array(2).fill(['box', 'issued_at', 'issuer', 'kind', 'purpose', 'sig', 'subject', 'v']),
    )
    // Neither the node's seed nor any part of it is in the file, as hex or as base64, and each box is the 92 bytes of a sealed 32.
    const bytes = readFileSync(file)
    expect(bytes.includes(Buffer.from(tripPlan.seed))).toBe(false)
    expect(bytes.includes(Buffer.from(Buffer.from(tripPlan.seed).toString('hex')))).toBe(false)
    expect(bytes.includes(Buffer.from(Buffer.from(tripPlan.seed).toString('base64').slice(0, 24)))).toBe(false)
    expect(documents.map((document) => Buffer.from(String(document['box']), 'base64').length)).toEqual([92, 92])

    const second = await startTestRelay({ file })
    const laptop = await connect(second, anaLaptop)
    laptop.send(followOf(0, 0))
    expect((await laptop.drain()).flatMap((m) => (m.type === 'owner-wrap' ? [m.wrap] : []))).toEqual([forAna.wrap, forLaptop.wrap])
    laptop.close()
    await second.close()
  })

  it('passes presence on and keeps it in no table', async () => {
    const file = path.join(folderFor('presence'), 'relay.db')
    const relay = await startTestRelay({ file })
    const ana = await connect(relay, anaDesktop)
    await ana.ask({ type: 'open', id: nextId(), room, control: openOf() })
    await ana.ask({ type: 'put-control', id: nextId(), room, control: grantOf(beaLaptop.person, 'edit') })
    const bea = await connect(relay, beaLaptop)
    ana.send(followOf(2, 0))
    bea.send(followOf(2, 0))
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
    expect(tables.map((table) => table.name).sort()).toEqual([
      'answers',
      'checkpoints',
      'control',
      'knocks',
      'owner_wraps',
      'readings',
      'records',
      'rooms',
      'wraps',
    ])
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
  it('give a new file its tables at this build’s version, and change nothing when they run again', () => {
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

  it('give each row of a file from before the marks a mark of its own, and leave what it holds', () => {
    const db = new DatabaseSync(':memory:')
    migrateRelay(db, 4)
    db.exec(`INSERT INTO rooms (room, owner, node, opened_at, controls, records) VALUES ('trip', 'ana', 'plan', 'then', 2, 3);
      INSERT INTO control (room, n, records, document, received_at) VALUES ('trip', 1, 0, x'01', 'then'), ('trip', 2, 0, x'02', 'then');
      INSERT INTO records (room, n, author, device, epoch, envelope, sealed, received_at) VALUES ('trip', 3, 'ana', 'desktop', 0, x'03', x'04', 'then');
      INSERT INTO checkpoints (room, n, covers, author, device, epoch, envelope, sealed, received_at) VALUES ('trip', 2, 1, 'ana', 'desktop', 0, x'05', x'06', 'then')`)
    migrateRelay(db)
    const marks = ['control', 'records', 'checkpoints'].flatMap((table) =>
      db
        .prepare(`SELECT mark FROM ${table} ORDER BY n`)
        .all()
        .map((row) => String(row['mark'])),
    )
    expect(marks).toHaveLength(4)
    expect(new Set(marks).size).toBe(4)
    for (const mark of marks) expect(mark).toMatch(/^[0-9a-f]{32}$/)
    expect(db.prepare('SELECT covers_mark FROM checkpoints').get()).toEqual({ covers_mark: null })
  })
})

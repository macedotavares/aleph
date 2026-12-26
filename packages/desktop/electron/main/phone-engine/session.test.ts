// The phone's session, phase by phase (M6, docs/plans/m6-phone-peer.md, step
// 7): what `open` finds and what each `step` does, on real better-sqlite3 and
// loro-crdt beside a computer's own document. `devices-phone.test.ts` holds
// the phone to the computers; here the session is held to its own rules.
//
// - Its index is the computers' schema, built again from the phone's own
//   document when the load's version changes (docs/engine.md, the phone's
//   rule 5), when a first read was cut short, and when it is gone.
// - A step does one unit of work, and the state says whether more waits.
// - A phone that has no document writes nothing in the folder.
// - What fails is a phase, never a throw the host has to catch.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { HOME_BLOCK_ID, present } from '@aleph/shared'
import { DB_FILENAME } from '../db/index.js'
import { DOCUMENT_DB } from '../document/store.js'
import { differences, indexState } from '../document/test-support.js'
import { LOAD_STAMP } from '../org-sync/load-version.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { saveDevices, settled, type Device } from '../../../test-support/devices.js'
import { PHONE, indexesApart, joined, phoneAsk, stepped, withPhones as withPhonesFrom, type Open } from '../../../test-support/phone-session.js'
import { PROJECT, STEP } from '../../../test-support/writer-workspace.js'
import { PhoneSession } from './session.js'

const LONG = 60_000

let pair = ''

beforeAll(async () => {
  pair = mkdtempSync(join(tmpdir(), 'aleph-phone-session-'))
  await saveDevices(pair)
}, LONG)

afterAll(() => {
  rmSync(pair, { recursive: true, force: true })
})

const withPhones = (fn: Parameters<typeof withPhonesFrom>[1]): Promise<void> => withPhonesFrom(pair, fn)

/** The phone's data folder beside the computers', by its name. */
const dataOf = (mac: Device, name = 'phone'): string => join(mac.doc.folder.folder, '..', name)

/** What the phone's file in the folder says, or null. */
const factsOf = (mac: Device) => mac.doc.folder.readDevice(PHONE.id)

/** The logs the phone wrote in the folder, by day. */
const logsOf = (mac: Device): string[] => mac.doc.folder.logs(PHONE.id).map((log) => log.day)

/** The first base of the folder, by its path. */
const baseOf = (mac: Device): string => join(mac.doc.folder.folder, '.aleph', 'document', present(mac.doc.folder.latestBase()).version)

/** A phone joined, in step and closed: what a later open starts from. A copy of its index, as it stood, is kept under `kept`. */
function joinedAndClosed(mac: Device, open: Open): { blocks: number; state: ReturnType<typeof indexState> } {
  const phone = joined(open)
  const held = { blocks: phone.state().blocks, state: indexState(present(phone.db)) }
  phone.close()
  return held
}

/** One statement run on a database of the phone's while no session holds it. */
function edit(path: string, sql: string, ...args: unknown[]): void {
  const db = new Sqlite(path)
  try {
    db.prepare(sql).run(...args)
  } finally {
    db.close()
  }
}

/** The rows a first read's parts reported, given to a session as its host's `read`. */
function counting(): { parts: Array<[number, number]>; read: (done: number, of: number) => void } {
  const parts: Array<[number, number]> = []
  return { parts, read: (done, of) => void parts.push([done, of]) }
}

describe('the phases', () => {
  it(
    'reads in one step, saying how far it is after each part, then is ready with nothing more to do',
    async () => {
      await withPhones((mac, open) => {
        const during: Array<ReturnType<PhoneSession['state']>> = []
        const phone: PhoneSession = open('phone', { part: 4, read: () => void during.push(phone.state()) })
        expect(phone.state()).toMatchObject({ version: 1, phase: 'reading', heardAt: null, more: true })
        expect(phone.state().reading, 'no part has ended yet').toBeUndefined()
        expect(phone.document).toBeNull()
        const step = phone.step()
        expect(step).toMatchObject({ changed: [], whole: true, state: { phase: 'ready', more: true } })
        expect(step.state.reading).toBeUndefined()
        expect(during.length).toBeGreaterThan(2)
        expect(during.every((s) => s.phase === 'reading' && s.more)).toBe(true)
        const of = present(during[0]?.reading).of
        expect(during.map((s) => present(s.reading).of)).toEqual(during.map(() => of))
        expect(present(during.at(-1)?.reading).done).toBe(of)
        expect(during[0]?.blocks).toBeLessThan(present(during.at(-1)).blocks)
        // The step after looks at the logs, and then nothing waits until the folder changes.
        expect(phone.step()).toMatchObject({ changed: [], whole: false, state: { phase: 'ready', more: false } })
        expect(phone.step()).toMatchObject({ changed: [], whole: false, state: { phase: 'ready', more: false } })
        expect(phone.state().blocks).toBe(mac.ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get())
      })
    },
    LONG,
  )

  it(
    'waits with no count while the base’s manifest has not arrived, and with one once it has',
    async () => {
      await withPhones((mac, open) => {
        const base = present(mac.doc.folder.latestBase())
        const manifest = join(baseOf(mac), 'manifest.json')
        const pack = join(baseOf(mac), 'pack-00.loro')
        renameSync(manifest, `${manifest}.away`)
        renameSync(pack, `${pack}.away`)
        const phone = open()
        expect(phone.state()).toMatchObject({ phase: 'waiting', more: false })
        expect(phone.state().waiting).toBeUndefined()
        renameSync(`${manifest}.away`, manifest)
        expect(phone.state().waiting, 'the folder is looked at in a step, never in a read of the state').toBeUndefined()
        phone.folderChanged()
        expect(phone.state().more).toBe(true)
        expect(phone.step().state).toMatchObject({ phase: 'waiting', waiting: { here: base.packs - 1, of: base.packs }, more: false })
        expect(existsSync(join(dataOf(mac), DOCUMENT_DB)), 'it has opened no document').toBe(false)
        expect(factsOf(mac), 'and written nothing in the folder').toBeNull()
        renameSync(`${pack}.away`, pack)
        phone.folderChanged()
        expect(phone.step().state, 'the base is whole: the read is due').toMatchObject({ phase: 'reading', more: true })
        expect(stepped(phone).state.phase).toBe('ready')
      })
    },
    LONG,
  )

  it(
    'goes back to waiting when the base it saw whole is gone as the read starts',
    async () => {
      await withPhones((mac, open) => {
        const phone = open()
        expect(phone.state().phase).toBe('reading')
        const pack = join(baseOf(mac), 'pack-00.loro')
        renameSync(pack, `${pack}.away`)
        expect(phone.step()).toMatchObject({ changed: [], whole: false, state: { phase: 'waiting', more: false } })
        expect(existsSync(join(dataOf(mac), DOCUMENT_DB))).toBe(false)
        renameSync(`${pack}.away`, pack)
        phone.folderChanged()
        expect(stepped(phone).state.phase).toBe('ready')
        expect(differences(indexState(present(phone.db)), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )

  it('fails as a phase, with its reason in one line, where its data folder can’t be made', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-phone-failed-'))
    try {
      mkdirSync(join(root, 'folder'))
      writeFileSync(join(root, 'in-the-way'), '')
      const phone = new PhoneSession(phoneAsk(join(root, 'folder'), join(root, 'in-the-way', 'data')))
      const state = phone.state()
      expect(state).toMatchObject({ version: 1, phase: 'failed', blocks: 0, heardAt: null, more: false })
      expect(state.failure).toMatch(/\S/)
      expect(state.failure).not.toContain('\n')
      expect(phone.db).toBeNull()
      phone.folderChanged()
      expect(phone.state().more, 'a failed session has no step to run').toBe(false)
      expect(phone.step()).toEqual({ state: phone.state(), changed: [], whole: false })
      phone.close()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it(
    'closes once: a step after it throws, and nothing more waits',
    async () => {
      await withPhones((mac, open) => {
        const phone = joined(open)
        phone.folderChanged()
        phone.close()
        expect(phone.state()).toMatchObject({ phase: 'ready', blocks: 0, more: false })
        expect(() => phone.step()).toThrow('the session is closed')
        expect(phone.db).toBeNull()
        expect(phone.document).toBeNull()
        phone.close()
        // Both databases are let go: another session opens them.
        expect(stepped(open()).state.phase).toBe('ready')
        expect(mac.doc.folder.readDevice(PHONE.id)).toMatchObject({ kind: 'phone' })
      })
    },
    LONG,
  )
})

describe('the index is built again from the phone’s own document', () => {
  /** The folder's bases put away, so that a read can only come from the phone's own document. */
  const withoutBases = (mac: Device): void => {
    const bases = join(mac.doc.folder.folder, '.aleph', 'document')
    renameSync(bases, `${bases}.away`)
  }

  it(
    'records the load’s version once the first read ends, with no file’s hash, and opens ready from then on',
    async () => {
      await withPhones((mac, open) => {
        const phone = joined(open)
        const index = present(phone.db)
        expect(index.prepare('SELECT sha256, size, dirty, build FROM org_file_state').all()).toEqual([{ sha256: '', size: 0, dirty: 0, build: LOAD_STAMP }])
        phone.close()
        const store = new Sqlite(join(dataOf(mac), DOCUMENT_DB), { readonly: true })
        try {
          // The files' signature the document keeps is the one of an index no file was loaded into, so the next open reads nothing whole.
          expect(store.prepare("SELECT value FROM meta WHERE key = 'files'").pluck().get()).toBe('/')
          expect(store.prepare('SELECT COUNT(*) FROM outbox').pluck().get()).toBe(0)
        } finally {
          store.close()
        }
        withoutBases(mac)
        const { parts, read } = counting()
        const again = open('phone', { read })
        expect(again.state()).toMatchObject({ phase: 'ready', more: true })
        expect(stepped(again).state).toMatchObject({ phase: 'ready', more: false })
        expect(parts, 'nothing is read again').toEqual([])
        expect(logsOf(mac)).toEqual([])
        expect(present(again.document).pending(), 'and nothing of the index is written into the document').toBe(false)
        expect(differences(indexState(present(again.db)), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )

  it.each([
    ['the load’s version changed', "UPDATE org_file_state SET build = 'load:1'"],
    ['a first read left it without its record', 'DELETE FROM org_file_state'],
    ['it is gone', null],
  ])(
    'when %s: the old index is deleted, and the new one holds what the old one held',
    async (_why, change) => {
      await withPhones((mac, open) => {
        const held = joinedAndClosed(mac, open)
        const data = dataOf(mac)
        // A row only the old index holds: it is in no new one.
        edit(join(data, DB_FILENAME), 'CREATE TABLE left_by_the_old_index (n INTEGER)')
        if (change === null) rmSync(join(data, DB_FILENAME))
        else edit(join(data, DB_FILENAME), change)
        // The computer writes on meanwhile, and its bases are away: the read is of the phone's document alone.
        updateBlock(mac.ctx, PROJECT, 'Renamed while the phone was closed', null)
        settled(mac)
        withoutBases(mac)
        const { parts, read } = counting()
        const phone = open('phone', { read })
        expect(phone.state()).toMatchObject({ phase: 'reading', more: true })
        expect(present(phone.db).prepare("SELECT COUNT(*) FROM sqlite_master WHERE name = 'left_by_the_old_index'").pluck().get()).toBe(0)
        const first = phone.step()
        expect(first).toMatchObject({ whole: true, state: { phase: 'ready', blocks: held.blocks, more: true } })
        expect(parts.length).toBeGreaterThan(0)
        expect(present(phone.document).joined, 'no base is joined').toBeNull()
        expect(differences(indexState(present(phone.db)), held.state), 'the index is the one the phone held').toEqual([])
        expect(present(phone.db).prepare('SELECT build FROM org_file_state').pluck().get()).toBe(LOAD_STAMP)
        // Then it takes what the computer wrote, as any step does.
        const took = stepped(phone)
        expect(took.changed).toContain(PROJECT)
        expect(differences(indexState(present(phone.db)), indexState(mac.ctx.db))).toEqual([])
        expect(present(phone.document).pending()).toBe(false)
        expect(logsOf(mac), 'a read of its own document is no edit: the phone logs nothing').toEqual([])
      })
    },
    LONG,
  )

  it(
    'when the phone’s document is gone, the index goes with it, and the phone joins as a new one does',
    async () => {
      await withPhones((mac, open) => {
        joinedAndClosed(mac, open)
        const data = dataOf(mac)
        edit(join(data, DB_FILENAME), 'CREATE TABLE left_by_the_old_index (n INTEGER)')
        for (const file of [DOCUMENT_DB, `${DOCUMENT_DB}-wal`, `${DOCUMENT_DB}-shm`]) rmSync(join(data, file), { force: true })
        const phone = open()
        expect(phone.state()).toMatchObject({ phase: 'reading', more: true })
        expect(present(phone.db).prepare("SELECT COUNT(*) FROM sqlite_master WHERE name = 'left_by_the_old_index'").pluck().get()).toBe(0)
        expect(stepped(phone).state.phase).toBe('ready')
        expect(present(phone.document).joined).toBe('whole')
        expect(differences(indexState(present(phone.db)), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )
})

describe('a take too large for one pass', () => {
  /** A clock that moves past a step's time at each reading of it: a step of the landing then takes one part, ten names. */
  const partAStep = (): (() => number) => {
    let at = 0
    return () => (at += 30)
  }

  it(
    'is imported in a step and lands a part a step, and every open page asks again once at its end',
    async () => {
      await withPhones((mac, open) => {
        const phone = joined(open, 'phone', { clock: partAStep() })
        const rows = Array.from({ length: 120 }, (_, i) => {
          const text = `A row of the long change, number ${String(i)}, with enough words in it to fill the log`
          return createBlock(mac.ctx, text, null, HOME_BLOCK_ID, positionAfterLast(mac.ctx.db, HOME_BLOCK_ID)).block.id
        })
        settled(mac)
        expect(present(phone.document).takeBytesWaiting()).toBeGreaterThan(16 * 1024)
        phone.folderChanged()
        const steps = [phone.step()]
        expect(steps[0], 'the import: nothing has landed yet').toMatchObject({ changed: [], whole: false, state: { phase: 'ready', more: true } })
        expect(present(phone.document).pendingTake()).toBe(true)
        while (present(steps.at(-1)).state.more) {
          steps.push(phone.step())
          if (steps.length > 5000) throw new Error('the take never landed')
        }
        expect(steps.length, 'it landed a part a step: over a hundred names, ten a part').toBeGreaterThan(12)
        const telling = steps.filter((s) => s.whole || s.changed.length > 0)
        expect(telling.length, 'one step tells the pages').toBe(1)
        expect(telling[0]?.whole).toBe(true)
        expect(new Set(telling[0]?.changed)).toEqual(new Set([...rows, ...present(telling[0]).changed]))
        expect(present(phone.document).pendingTake()).toBe(false)
        expect(differences(indexState(present(phone.db)), indexState(mac.ctx.db))).toEqual([])
        expect(indexesApart(present(phone.db), mac.ctx.db, ['the phone', 'the Mac'], { only: ['blocks', 'placements'] })).toEqual([])
        expect(present(phone.document).pending()).toBe(false)
        expect(logsOf(mac), 'the phone wrote nothing of its own').toEqual([])
      })
    },
    LONG,
  )

  it(
    'stopped while it lands, it lands whole at the next open',
    async () => {
      await withPhones((mac, open) => {
        const phone = joined(open, 'phone', { clock: partAStep() })
        for (let i = 0; i < 120; i++) {
          const text = `A row of the change that was stopped, number ${String(i)}, with enough words in it to fill the log`
          createBlock(mac.ctx, text, null, STEP, positionAfterLast(mac.ctx.db, STEP))
        }
        settled(mac)
        phone.folderChanged()
        phone.step()
        phone.step()
        phone.step()
        // The import, then two parts of ten names each, of more than a hundred: the take's record is still there to land.
        expect(phone.state().more, 'the landing is under way').toBe(true)
        expect(present(phone.document).pendingTake()).toBe(true)
        expect(differences(indexState(present(phone.db)), indexState(mac.ctx.db))).not.toEqual([])
        phone.close()
        const again = open()
        expect(again.state()).toMatchObject({ phase: 'ready', more: true })
        const landed = stepped(again)
        expect(landed.whole).toBe(true)
        expect(present(again.document).pendingTake()).toBe(false)
        expect(differences(indexState(present(again.db)), indexState(mac.ctx.db))).toEqual([])
        expect(present(again.document).pending()).toBe(false)
        expect(logsOf(mac), 'the phone wrote nothing of its own').toEqual([])
      })
    },
    LONG,
  )
})

describe('the device', () => {
  it('keeps an id of its own beside its index when the host gives none, the same at every open', () => {
    const root = mkdtempSync(join(tmpdir(), 'aleph-phone-device-'))
    try {
      mkdirSync(join(root, 'folder'))
      const idOf = (): unknown => (JSON.parse(readFileSync(join(root, 'data', 'device.json'), 'utf8')) as { id?: unknown }).id
      const first = new PhoneSession(phoneAsk(join(root, 'folder'), join(root, 'data'), null))
      first.close()
      const id = idOf()
      expect(id).toMatch(/^[0-9a-f-]{36}$/)
      const second = new PhoneSession(phoneAsk(join(root, 'folder'), join(root, 'data'), null))
      second.close()
      expect(idOf()).toBe(id)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it(
    'says it runs at the open and at a step after the folder changed, at most once a minute',
    async () => {
      await withPhones((mac, open) => {
        const start = mac.clock.now
        const phone = open()
        expect(factsOf(mac), 'a whole base is here: it says so before the read').toMatchObject({ name: PHONE.name, kind: 'phone', seen: start })
        stepped(phone)
        const joinedFacts = present(factsOf(mac))
        expect(joinedFacts).toMatchObject({ kind: 'phone', seen: start, seed: mac.doc.store.meta('seed') })
        expect(joinedFacts.writes, 'it holds no tenure').toBeUndefined()
        // Half a minute on, a change in the folder: its file is left as it is.
        mac.clock.now = start + 30_000
        phone.folderChanged()
        stepped(phone)
        expect(factsOf(mac)).toEqual(joinedFacts)
        // A step with no change in the folder says nothing, however late.
        mac.clock.now = start + 300_000
        phone.step()
        expect(factsOf(mac)).toEqual(joinedFacts)
        // Past the minute, the step after a change says it runs, and keeps what the document wrote there.
        phone.folderChanged()
        stepped(phone)
        expect(factsOf(mac)).toEqual({ ...joinedFacts, seen: start + 300_000 })
      })
    },
    LONG,
  )
})

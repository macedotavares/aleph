// The phone as a device of the workspace, against the computers' own code (M6,
// docs/plans/m6-phone-peer.md, step 7): a `PhoneSession` in this process, on
// real better-sqlite3 and loro-crdt, beside the two computers `withDevices`
// makes over one folder. The eight cases are the plan's: it joins, it takes,
// it waits for a base still arriving, it joins a base of another lineage
// again, it leaves an empty folder as it found it, a first read cut short
// starts again, the computers list it as a phone, and each session takes a
// peer of its own.
//
// A phone's index is read from the document alone, where a computer's is
// loaded from the files, so the two are held to each other in the document's
// form (`indexState`) and, on the workspace as seeded, table by table in the
// tables a node is drawn from, the ids a read draws named by what they belong
// to (`test-support/index-tables.ts`).

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { HOME_BLOCK_ID, bucketOf, hostTimeZone, present } from '@aleph/shared'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { documentSeeded, WorkspaceDocument } from '../document/document.js'
import { DocumentFolder, PACK_BUCKETS, type DeviceFile } from '../document/folder.js'
import { othersApart } from '../document/others-apart.js'
import { WriterRole, lineageStands, listDevices } from '../document/role.js'
import { DOCUMENT_DB } from '../document/store.js'
import { differences, indexState } from '../document/test-support.js'
import { recordOrgFiles } from '../org-file-state.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { exchange, reopened, same, saveDevices, settled, type Device } from '../../../test-support/devices.js'
import { PHONE, filesUnder, indexesApart, joined, nodesApart, phoneAsk, stepped, withPhones as withPhonesFrom } from '../../../test-support/phone-session.js'
import { SCENARIOS } from '../../../test-support/scenarios.js'
import { FILM, PERSON, PROJECT, STEP } from '../../../test-support/writer-workspace.js'
import { PhoneSession } from './session.js'

// A case copies the pair, opens both computers and reads the document into a phone's index or two.
const LONG = 60_000

// The two computers every case starts from, made once (`saveDevices`): each case takes its own copy.
let pair = ''

beforeAll(async () => {
  pair = mkdtempSync(join(tmpdir(), 'aleph-devices-phone-'))
  await saveDevices(pair)
}, LONG)

afterAll(() => {
  rmSync(pair, { recursive: true, force: true })
})

/** `withPhones` over this file's pair. */
const withPhones = (fn: Parameters<typeof withPhonesFrom>[1]): Promise<void> => withPhonesFrom(pair, fn)

/** The phone's index, open. */
const indexOf = (phone: PhoneSession) => present(phone.db)

/** The phone's facts in the folder. */
const factsOf = (mac: Device): DeviceFile | null => mac.doc.folder.readDevice(PHONE.id)

/** What the phone's own folder in the workspace holds, by path. */
const phoneFiles = (mac: Device): string[] => {
  const dir = join(mac.doc.folder.folder, '.aleph', 'devices', PHONE.id)
  return existsSync(dir) ? filesUnder(dir).map((line) => line.replace(/ \d+$/, '')) : []
}

/** The folder of the bases. */
const basesIn = (mac: Device): string => join(mac.doc.folder.folder, '.aleph', 'document')

// The writer's cases whose join leaves the phone apart from the computer, each with the bug that says why: the case is
// left out until the bug is fixed, and comes back in the commit that takes its line away. #2073: a document read into an
// index no file was loaded into brings a trashed day back, with the month and the year a day needs.
const KNOWN_APART: ReadonlyArray<readonly [start: string, bug: string]> = [['after a day’s one row trashed, the day after it trashed', '#2073']]

describe('1. a phone joins a seeded workspace', () => {
  it(
    'holds every block the computer holds: its row, its places, its tags and its fields, table by table',
    async () => {
      await withPhones((mac, open) => {
        const phone = open()
        expect(phone.state()).toMatchObject({ phase: 'reading', blocks: indexOf(phone).prepare('SELECT COUNT(*) FROM blocks').pluck().get(), more: true })
        const read = stepped(phone)
        expect(read.state).toMatchObject({ phase: 'ready', more: false })
        expect(read.whole, 'every open page asks again once the read ends').toBe(true)
        expect(read.state.blocks).toBe(mac.ctx.db.prepare('SELECT COUNT(*) FROM blocks').pluck().get())
        expect(read.state.heardAt, 'it heard the computer whose base it joined').not.toBeNull()
        expect(present(phone.document).joined).toBe('whole')
        expect(nodesApart(indexOf(phone), mac.ctx.db)).toEqual([])
        expect(differences(indexState(indexOf(phone)), indexState(mac.ctx.db))).toEqual([])
        // It wrote its own file, and nothing else: no log, no base, no org file.
        expect(phoneFiles(mac)).toEqual(['device.json'])
        expect(factsOf(mac)).toMatchObject({ kind: 'phone', name: PHONE.name, seed: mac.doc.store.meta('seed'), base: mac.doc.heldBase() })
        expect(present(phone.document).pending()).toBe(false)
      })
    },
    LONG,
  )

  // The writer's cases, each written on the computer and logged before the phone comes: the join reads the base and
  // the log, and the phone's index is held to the computer's in the document's form.
  it.each(SCENARIOS.filter(([name]) => !KNOWN_APART.some(([start]) => name.startsWith(start))))(
    'holds what the computer holds after the writer’s case %s',
    async (name, run) => {
      await withPhones((mac, open) => {
        run(mac.ctx, () => {
          mac.clock.now += 60_000
          settled(mac)
        })
        settled(mac)
        const phone = joined(open)
        expect(differences(indexState(indexOf(phone)), indexState(mac.ctx.db)), name).toEqual([])
        expect(phoneFiles(mac), 'a join writes no log').toEqual(['device.json'])
      })
    },
    LONG,
  )
})

describe('2. the computer edits, saves and flushes', () => {
  it(
    'the phone’s step takes it, and names the edited block',
    async () => {
      await withPhones((mac, open) => {
        const phone = joined(open)
        updateBlock(mac.ctx, PROJECT, 'The project, renamed on the computer', null)
        settled(mac)
        // Nothing waits until the host says the folder changed.
        expect(phone.state().more).toBe(false)
        expect(phone.step()).toMatchObject({ changed: [], whole: false })
        phone.folderChanged()
        expect(phone.state().more).toBe(true)
        const took = stepped(phone)
        expect(took.changed).toContain(PROJECT)
        expect(took.whole, 'a text alone names its block, and no other page asks again').toBe(false)
        expect(indexOf(phone).prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(PROJECT)).toBe('The project, renamed on the computer')
        expect(differences(indexState(indexOf(phone)), indexState(mac.ctx.db))).toEqual([])
        expect(phoneFiles(mac), 'a take that leaves nothing to repair writes no log').toEqual(['device.json'])
      })
    },
    LONG,
  )

  it(
    'a row made on the computer has every open page ask again: its parent’s list names no block',
    async () => {
      await withPhones((mac, open) => {
        const phone = joined(open)
        const row = createBlock(mac.ctx, 'A row made on the computer', null, HOME_BLOCK_ID, positionAfterLast(mac.ctx.db, HOME_BLOCK_ID)).block.id
        settled(mac)
        phone.folderChanged()
        const took = stepped(phone)
        expect(took.changed).toContain(row)
        expect(took.whole).toBe(true)
        expect(nodesApart(indexOf(phone), mac.ctx.db)).toEqual([])
      })
    },
    LONG,
  )

  it(
    'two computers’ crossed edits reach the phone as they reach each other, and what the phone logs changes neither',
    async () => {
      await withPhones((mac, open, other) => {
        const phone = joined(open)
        // Each computer writes while apart from the other: one text set on both, a row made under two parents.
        updateBlock(mac.ctx, PROJECT, 'Named on the first computer', null, { at: mac.clock.now })
        createBlock(mac.ctx, 'Under the film, from the first', null, FILM, positionAfterLast(mac.ctx.db, FILM))
        settled(mac)
        other.clock.now += 60_000
        updateBlock(other.ctx, PROJECT, 'Named on the second computer', null, { at: other.clock.now })
        createBlock(other.ctx, 'Under the step, from the second', null, STEP, positionAfterLast(other.ctx.db, STEP))
        updateBlock(other.ctx, PERSON, 'Ana, renamed on the second', null, { at: other.clock.now })
        settled(other)
        // The phone takes both logs before either computer has taken the other's.
        phone.folderChanged()
        stepped(phone)
        exchange([mac, other])
        phone.folderChanged()
        stepped(phone)
        // And the computers take whatever the phone logged.
        exchange([mac, other])
        phone.folderChanged()
        stepped(phone)
        same(mac, other, 'the two computers')
        expect(differences(indexState(indexOf(phone)), indexState(mac.ctx.db))).toEqual([])
        expect(present(phone.document).pending(), 'nothing of the phone’s waits for its log').toBe(false)
      })
    },
    LONG,
  )
})

describe('3. a base whose pack has not arrived', () => {
  it(
    'keeps the phone waiting, with nothing of its own in the folder, and the join happens once the pack arrives',
    async () => {
      await withPhones((mac, open) => {
        const base = present(mac.doc.folder.latestBase())
        // The pack holding Home's bucket has not arrived yet.
        const pack = Math.floor(bucketOf(HOME_BLOCK_ID, base.buckets) / PACK_BUCKETS)
        const path = join(basesIn(mac), base.version, `pack-${String(pack).padStart(2, '0')}.loro`)
        renameSync(path, `${path}.away`)
        const phone = open()
        expect(phone.state()).toMatchObject({ phase: 'waiting', waiting: { here: base.packs - 1, of: base.packs }, more: false })
        expect(phone.step().state.phase).toBe('waiting')
        phone.folderChanged()
        expect(stepped(phone).state).toMatchObject({ phase: 'waiting', more: false })
        expect(phone.document).toBeNull()
        expect(documentSeeded(join(mac.doc.folder.folder, '..', 'phone'))).toBe(false)
        expect(phoneFiles(mac), 'a phone that waits writes nothing').toEqual([])
        // The pack comes, and the host says the folder changed.
        renameSync(`${path}.away`, path)
        phone.folderChanged()
        const read = stepped(phone)
        expect(read.state.phase).toBe('ready')
        expect(read.whole).toBe(true)
        expect(nodesApart(indexOf(phone), mac.ctx.db)).toEqual([])
      })
    },
    LONG,
  )
})

describe('4. a base of another lineage', () => {
  it(
    'makes the phone join the workspace’s document again, and its index is the computer’s after',
    async () => {
      await withPhones((mac, open, other) => {
        // The second computer lost its document and seeds one of its own, a minute later, from files whose record
        // reads otherwise, while the first's base is away: a newer lineage, whose base is the one the phone finds.
        const aside = join(mac.doc.folder.folder, '..', 'held-base')
        cpSync(basesIn(mac), aside, { recursive: true })
        rmSync(basesIn(mac), { recursive: true, force: true })
        other.clock.now = mac.clock.now + 60_000
        reopened(other, () => {
          for (const file of readdirSync(present(other.dir))) if (file.startsWith(DOCUMENT_DB)) rmSync(join(present(other.dir), file))
          recordOrgFiles(other.ctx.db, new Map([['home.org', { blob: 'a-blob-of-its-own', size: 1, mtimeMs: 0 }]]), [], { all: [] }, 'test')
        })
        const newer = present(other.doc.lineage())
        const workspace = present(mac.doc.lineage())
        expect(newer.seed).not.toBe(workspace.seed)
        expect(present(other.doc.folder.latestBase()).seed).toBe(newer.seed)
        const phone = joined(open)
        expect(factsOf(mac)).toMatchObject({ seed: newer.seed })
        // The workspace's base arrives, of the older lineage, and its computer has written since.
        cpSync(aside, basesIn(mac), { recursive: true })
        updateBlock(mac.ctx, PROJECT, 'Written on the first computer, on the workspace’s lineage', null)
        const row = createBlock(mac.ctx, 'A row the newer lineage never held', null, HOME_BLOCK_ID, positionAfterLast(mac.ctx.db, HOME_BLOCK_ID)).block.id
        settled(mac)
        phone.folderChanged()
        const rejoined = stepped(phone)
        expect(present(phone.document).joined).toBe('rejoined')
        expect(rejoined.whole).toBe(true)
        expect(rejoined.changed).toContain(row)
        expect(present(phone.document).lineage()).toEqual(workspace)
        expect(factsOf(mac)).toMatchObject({ kind: 'phone', seed: workspace.seed, base: mac.doc.heldBase() })
        expect(differences(indexState(indexOf(phone)), indexState(mac.ctx.db))).toEqual([])
        expect(nodesApart(indexOf(phone), mac.ctx.db)).toEqual([])
        // It made no edit on the lineage it left, so it makes none again on the one it joins.
        expect(phoneFiles(mac)).toEqual(['device.json'])
        // And it goes on taking the workspace's logs.
        updateBlock(mac.ctx, STEP, 'A step, after the phone came back', null)
        settled(mac)
        phone.folderChanged()
        expect(stepped(phone).changed).toContain(STEP)
        expect(differences(indexState(indexOf(phone)), indexState(mac.ctx.db))).toEqual([])
      })
    },
    LONG,
  )
})

describe('5. an empty folder', () => {
  let root = ''

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'aleph-phone-empty-'))
  })

  afterAll(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it.each([
    ['holding nothing', []],
    ['holding the workspace’s files and no document', ['home.org']],
  ])('%s gives no base, and gains no file', (name, files) => {
    const folder = join(root, name, 'folder')
    mkdirSync(folder, { recursive: true })
    for (const file of files) writeFileSync(join(folder, file), '')
    const before = filesUnder(folder)
    const phone = new PhoneSession(phoneAsk(folder, join(root, name, 'data')))
    try {
      expect(phone.state()).toEqual({ version: 1, phase: 'no-base', blocks: phone.state().blocks, heardAt: null, more: false })
      phone.folderChanged()
      expect(stepped(phone).state).toMatchObject({ phase: 'no-base', more: false })
      expect(phone.document).toBeNull()
    } finally {
      phone.close()
    }
    expect(filesUnder(folder)).toEqual(before)
    expect(existsSync(join(root, name, 'data', DOCUMENT_DB)), 'and no document of its own').toBe(false)
  })
})

describe('6. a first read stopped after its second part', () => {
  it(
    'keeps the document, and the next open starts the index again: it ends as one read in one go',
    async () => {
      await withPhones((mac, open) => {
        const folder = mac.doc.folder.folder
        // The read in one go: the document with no parts asked for.
        const wholeDir = join(folder, '..', 'whole')
        const wholeDb = openDatabase(wholeDir)
        const whole = new WorkspaceDocument(wholeDb, {
          dir: wholeDir,
          folder,
          zone: hostTimeZone(),
          later: () => {},
          now: () => mac.clock.now,
          writes: () => false,
          kind: 'phone',
          identity: { id: '0f000000-0000-4000-8000-0000000000f2', name: 'A phone that reads in one go' },
        })
        try {
          whole.open()
          const held = wholeDb.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
          // The read stops as its second part ends, as iOS stops an app.
          const parts: Array<[number, number]> = []
          const stopping = open('phone', {
            part: 3,
            read: (done, of) => {
              parts.push([done, of])
              if (parts.length === 2) throw new Error('the read was stopped')
            },
          })
          const empty = stopping.state().blocks
          const stopped = stopping.step()
          expect(stopped.state).toMatchObject({ phase: 'failed', failure: 'the read was stopped', more: false })
          expect(parts.length).toBe(2)
          // The session let go of both databases with nothing flushed: on disk, what a stop leaves.
          const data = join(folder, '..', 'phone')
          const left = new Sqlite(join(data, DB_FILENAME), { readonly: true })
          const store = new Sqlite(join(data, DOCUMENT_DB), { readonly: true })
          try {
            const kept = left.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number
            expect(kept, 'the two parts are in the index').toBeGreaterThan(empty)
            expect(kept).toBeLessThan(held)
            expect(left.prepare('SELECT COUNT(*) FROM org_file_state').pluck().get(), 'the index does not say it was read whole').toBe(0)
            expect(store.prepare("SELECT value FROM meta WHERE key = 'seeded'").pluck().get(), 'the document is kept').toBe('1')
            expect(store.prepare("SELECT value FROM meta WHERE key = 'files'").pluck().get(), 'and has seen no index').toBeUndefined()
            expect(store.prepare('SELECT COUNT(*) FROM outbox').pluck().get()).toBe(0)
          } finally {
            left.close()
            store.close()
          }
          expect(phoneFiles(mac)).toEqual(['device.json'])
          // Opened again: the index starts again, read from the phone's own document.
          const progress: Array<[number, number]> = []
          const again = open('phone', {
            part: 3,
            read: (done, of) => {
              progress.push([done, of])
            },
          })
          expect(again.state()).toMatchObject({ phase: 'reading', blocks: empty, more: true })
          const read = stepped(again)
          expect(read.state.phase).toBe('ready')
          expect(present(again.document).joined, 'no base is joined a second time').toBeNull()
          expect(indexesApart(indexOf(again), wholeDb, ['read again', 'in one go'], { leaveOut: ['org_file_state'] })).toEqual([])
          expect(progress.at(-1)?.[0]).toBe(progress.at(-1)?.[1])
          expect(progress.every(([done, of], i) => of === progress[0]?.[1] && done >= (progress[i - 1]?.[0] ?? 0))).toBe(true)
          expect(phoneFiles(mac), 'and it wrote no log').toEqual(['device.json'])
        } finally {
          whole.close()
          wholeDb.close()
        }
      })
    },
    LONG,
  )
})

describe('7. the computer’s list of devices', () => {
  it(
    'names the phone as a phone that writes no file, and a phone’s document never counts as apart',
    async () => {
      await withPhones((mac, open) => {
        joined(open)
        const now = mac.clock.now
        const role = new WriterRole(
          mac.doc.folder,
          mac.doc.identity.name,
          {
            flush: () => {},
            handOver: () => 'done',
            kept: () => {},
            ready: () => true,
            took: () => {},
            left: () => {},
            heard: () => mac.doc.heardVersion(),
            held: () => mac.doc.held(),
            lineage: () => mac.doc.lineage(),
            baseLineage: () => null,
            base: () => mac.doc.heldBase(),
          },
          () => now,
        )
        const listed = listDevices(role, mac.doc.folder, mac.doc.identity.name, now).find((d) => d.id === PHONE.id)
        expect(listed).toEqual({ id: PHONE.id, name: PHONE.name, kind: 'phone', self: false, heardAt: now, open: true, writes: false })
        const mine = mac.doc.store.meta('seed')
        const facts = present(factsOf(mac))
        expect(lineageStands(facts, now), 'its lineage counts for nothing in the workspace’s').toBe(false)
        expect(othersApart(mac.doc.folder, mine)).toBe(false)
        // Its file naming another seed, as a phone still on a lineage the workspace left: no computer is held for it.
        const phoneFolder = new DocumentFolder(mac.doc.folder.folder, PHONE.id)
        phoneFolder.writeDevice({ ...facts, seed: '12345', seededAt: 1 })
        expect(othersApart(mac.doc.folder, mine)).toBe(false)
        // The same file from a computer would hold them.
        phoneFolder.writeDevice({ ...facts, kind: 'desktop', seed: '12345', seededAt: 1 })
        expect(othersApart(mac.doc.folder, mine)).toBe(true)
      })
    },
    LONG,
  )
})

describe('8. two sessions opened on one data folder in turn', () => {
  it(
    'take different peers, as one device, and the second reads nothing again',
    async () => {
      await withPhones((mac, open) => {
        const first = joined(open)
        const peer = present(first.document).store.peer
        first.close()
        let read = 0
        const second = open('phone', {
          read: () => {
            read++
          },
        })
        expect(second.state(), 'its index is whole: it is ready as it opens').toMatchObject({ phase: 'ready', more: true })
        expect(present(second.document).store.peer).not.toBe(peer)
        expect(present(second.document).identity).toEqual(PHONE)
        expect(stepped(second).state).toMatchObject({ phase: 'ready', more: false })
        expect(read, 'no part of a read ran').toBe(0)
        expect(present(second.document).pending()).toBe(false)
        expect(phoneFiles(mac)).toEqual(['device.json'])
        expect(nodesApart(indexOf(second), mac.ctx.db)).toEqual([])
      })
    },
    LONG,
  )
})

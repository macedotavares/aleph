// A day's log that a sync service brings late, or never (backlog #2244). The computer that lacks it hears the days
// after it, so its base claims that day too, and a base another computer wrote does hold it: either way the log went
// after 90 days, and its edits stood on one computer alone. Each computer keeps a copy of the folder here, with a
// stand-in sync service between them that holds a file back.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { HOME_BLOCK_ID, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { askCloudForFile } from '../platform.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { missedRecords } from './base-look.js'
import { WorkspaceDocument } from './document.js'
import { DocumentFolder } from './folder.js'
import { loro } from './loro.js'
import { exchange, reopened, same, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { FolderSync } from '../../../test-support/folder-sync.js'
import { evict, placeholderOf } from '../../../test-support/icloud-placeholders.js'
import { importAsJob } from '../../../test-support/take-job.js'
import { DETAIL, PERSON, PROJECT, STEP } from '../../../test-support/writer-workspace.js'

vi.mock('../platform.js', async (original) => ({ ...(await original<typeof import('../platform.js')>()), askCloudForFile: vi.fn() }))

const DAY = 24 * 3600 * 1000
const HELD_DAY = '2026-11/05'
const HELD = 'Call the plumber'

const content = (d: Device, id: string) => d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
/** The days of `of`'s logs in `d`'s copy of the folder. */
const logDays = (d: Device, of: Device) => d.doc.folder.logs(of.doc.identity.id).map((l) => l.day)
/** The bases in `d`'s copy, by version: the stand-in service takes a base's files away and leaves its folder. */
function bases(d: Device): string[] {
  const root = join(d.doc.folder.folder, '.aleph', 'document')
  return readdirSync(root).filter((v) => existsSync(join(root, v, 'manifest.json')))
}
const row = (d: Device, text: string) => createBlock(d.ctx, text, null, HOME_BLOCK_ID, positionAfterLast(d.ctx.db, HOME_BLOCK_ID)).block.id

interface Pair {
  a: Device
  b: Device
  sync: FolderSync
  /** Days pass on both, `every` days at a time: both save, sync runs, both take. Those of `closed` do nothing. */
  pass: (days: number, how?: { every?: number; closed?: readonly Device[]; each?: (day: number) => void }) => void
}

/** Two computers, each with its own copy of the folder, and `fn`. */
async function twoCopies(writes: readonly [boolean, boolean], fn: (p: Pair) => void | Promise<void>): Promise<void> {
  await withDevices(async (a, b) => {
    const mine = a.doc.folder.folder
    const theirs = join(mine, '..', 'folder-b')
    const staging = join(mine, '..', 'staging')
    mkdirSync(staging)
    b.doc.close()
    cpSync(mine, theirs, { recursive: true })
    b.doc = new WorkspaceDocument(b.ctx.db, {
      dir: present(b.dir),
      folder: theirs,
      zone: hostTimeZone(),
      later: () => {},
      now: () => b.clock.now,
      writes: () => b.role.writes,
    })
    b.doc.open()
    b.doc.settle()
    const sync = new FolderSync([mine, theirs], 0, staging)
    sync.step()
    const pass: Pair['pass'] = (days, { every = 5, closed = [], each } = {}) => {
      const open = [a, b].filter((d) => !closed.includes(d))
      for (let day = every; day <= days; day += every) {
        for (const d of [a, b]) d.clock.now += every * DAY
        each?.(day)
        for (const d of open) settled(d)
        crossed({ sync, open })
      }
    }
    await fn({ a, b, sync, pass })
  }, writes)
}

/** Sync runs, each open computer takes and looks at what came, twice over, so what the first round finds lands. */
function crossed({ sync, open }: { sync: FolderSync; open: readonly Device[] }): void {
  for (let round = 0; round < 3; round++) {
    if (sync.up) sync.step()
    for (const d of open) d.doc.take()
    for (const d of open) settled(d)
  }
  if (sync.up) sync.step()
}

/** `b` edits a row whose log the service holds back, then writes on the next day, which arrives. */
function heldBack({ a, b, sync }: Pair): void {
  sync.held = (path) => path.includes(b.doc.identity.id) && path.endsWith('2026-11/05.loro')
  updateBlock(b.ctx, PERSON, HELD, null)
  settled(b)
  for (const d of [a, b]) d.clock.now += DAY
  updateBlock(b.ctx, STEP, 'Post the parcel', null)
  settled(b)
  crossed({ sync, open: [a, b] })
  expect(content(a, STEP), 'the next day, which arrived').toBe('Post the parcel')
  expect(content(a, PERSON), 'the day held back').toBe('Ana')
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("a day's log another computer never got (#2244)", () => {
  it('stays while the base of a computer that lacks it claims its day, and its edits arrive in the newest log after 90 days', async () => {
    await twoCopies([true, false], (p) => {
      const { a, b } = p
      heldBack(p)
      p.pass(80)
      const base = present(b.doc.folder.latestBase())
      expect([base.by, base.logs[b.doc.identity.id]], 'a base that claims the day after').toEqual([a.doc.identity.id, '2026-11/06'])
      expect(logDays(b, b)).toContain(HELD_DAY)
      expect(content(a, PERSON)).toBe('Ana')
      p.pass(15)
      expect(content(a, PERSON), 'the edit, in a log written since').toBe(HELD)
      expect(logDays(b, b), 'the log held back, whose edits a newer one holds').not.toContain(HELD_DAY)
      same(a, b, 'after 95 days')
      // The next bases hold it all: only the newest logs stay, whatever is never brought.
      p.pass(150)
      expect(logDays(b, b)).toEqual([])
      same(a, b, 'after 245 days')
    })
  })

  it('goes once the base of the computer that wrote it holds it, and the other takes its edits from that base', async () => {
    await twoCopies([false, true], (p) => {
      const { a, b } = p
      heldBack(p)
      p.pass(35)
      expect(present(a.doc.folder.latestBase()).by).toBe(b.doc.identity.id)
      expect(content(a, PERSON), 'the edit, from the base').toBe(HELD)
      p.pass(65)
      expect(logDays(b, b)).not.toContain(HELD_DAY)
      same(a, b, 'after 100 days')
    })
  })

  it('loses nothing as the two write the base in turn, with an edit every few days on both', async () => {
    await twoCopies([true, false], (p) => {
      const { a, b } = p
      heldBack(p)
      p.pass(140, {
        each: (day) => {
          for (const d of [a, b]) d.role.writes = (Math.floor(day / 35) % 2 === 0) === (d === a)
          updateBlock(b.ctx, PROJECT, `The shed, day ${String(day)}`, null)
          updateBlock(a.ctx, DETAIL, `The roof, day ${String(day)}`, null)
          if (day % 20 === 0) row(b, `Row of day ${String(day)}`)
        },
      })
      expect(content(a, PERSON)).toBe(HELD)
      expect(logDays(b, b)).not.toContain(HELD_DAY)
      same(a, b, 'after 140 days')
      expect(bases(a), 'one base').toHaveLength(1)
    })
  })

  it('arrives on day 91: taken as any log', async () => {
    await twoCopies([true, false], (p) => {
      const { a, b, sync } = p
      heldBack(p)
      // The computer that wrote it is closed, and moves nothing.
      p.pass(90, { closed: [b] })
      sync.held = () => false
      crossed({ sync, open: [a] })
      expect(content(a, PERSON)).toBe(HELD)
      p.pass(40)
      same(a, b, 'after 130 days')
    })
  })

  it('kept online only on the other computer: asked for, and written again after 90 days', async () => {
    await twoCopies([true, false], async (p) => {
      const { a, b, sync } = p
      heldBack(p)
      const there = present(b.doc.folder.logs().find((l) => l.day === HELD_DAY)).path.replace(b.doc.folder.folder, a.doc.folder.folder)
      mkdirSync(dirname(there), { recursive: true })
      const placeholder = placeholderOf(there)
      writeFileSync(placeholder, 'a placeholder')
      const { held } = sync
      sync.held = (path) => held(path) || path.endsWith('.icloud')
      p.pass(60)
      // `askAway` sends the files met in one turn together.
      await Promise.resolve()
      expect(existsSync(placeholder)).toBe(true)
      expect(vi.mocked(askCloudForFile).mock.calls.flat()).toContain(there)
      expect(a.doc.inStep(), 'its log still waits').toBe(false)
      p.pass(35)
      expect(content(a, PERSON)).toBe(HELD)
      expect(logDays(b, b)).not.toContain(HELD_DAY)
      same(a, b, 'after 95 days')
    })
  })

  it('reaches a third computer that joins from a base that lacks it', async () => {
    await twoCopies([true, false], (p) => {
      const { a, b, sync } = p
      heldBack(p)
      p.pass(40)
      const dir = join(a.doc.folder.folder, '..', 'c')
      const zone = hostTimeZone()
      const db = openDatabase(dir)
      loadWorkspace(db, renderWorkspace(a.ctx.db).text, { zone })
      const doc = new WorkspaceDocument(db, { dir, folder: a.doc.folder.folder, zone, later: () => {}, now: () => a.clock.now, writes: () => false })
      const c: Device = { ctx: { db, requestOrgSync: () => {} }, doc, clock: a.clock, role: { writes: false }, dir }
      try {
        doc.open()
        doc.settle()
        expect(doc.joined).not.toBeNull()
        expect(content(c, PERSON)).toBe('Ana')
        p.pass(55)
        crossed({ sync, open: [a, b, c] })
        expect(content(c, PERSON)).toBe(HELD)
        same(a, c, 'the third computer')
      } finally {
        doc.close()
        db.close()
      }
    })
  })
})

describe("this computer's own logs after 90 days (#2244)", () => {
  it('one kept online only goes once a base was found to hold it, and stays while none was asked', async () => {
    await twoCopies([true, false], ({ a, pass }) => {
      updateBlock(a.ctx, PERSON, HELD, null)
      settled(a)
      const first = present(a.doc.folder.logs()[0])
      pass(35, { closed: [], each: (day) => void updateBlock(a.ctx, STEP, `Day ${String(day)}`, null) })
      // The base of day 35 holds it, and was looked at; the second log is freed before any base is asked about it.
      const last = present(a.doc.folder.logs().at(-1))
      for (const { path } of [first, last]) evict(path, 'Nextcloud')
      pass(20)
      expect(logDays(a, a)).toEqual(expect.arrayContaining([first.day, last.day]))
      pass(85)
      expect(logDays(a, a)).not.toContain(first.day)
      expect(logDays(a, a), 'a log no base was asked about').toEqual([last.day])
      expect(existsSync(placeholderOf(last.path, 'Nextcloud'))).toBe(true)
    })
  })

  it('one that changed since a base was asked waits for the next', async () => {
    await twoCopies([true, false], ({ a, pass }) => {
      updateBlock(a.ctx, PERSON, HELD, null)
      settled(a)
      const { path } = present(a.doc.folder.logs()[0])
      pass(35)
      writeFileSync(path, Buffer.concat([readFileSync(path), Buffer.alloc(3)]))
      pass(15)
      a.clock.now += 45 * DAY
      a.doc.saved()
      expect(logDays(a, a), 'a new base is due, and none was asked since').toEqual([HELD_DAY])
      a.doc.settle()
      a.clock.now += DAY
      a.doc.saved()
      expect(logDays(a, a)).toEqual([])
    })
  })

  it('one that does not start as a log does stays, since nothing can be asked about it', async () => {
    await twoCopies([true, false], ({ a, pass }) => {
      updateBlock(a.ctx, PERSON, HELD, null)
      settled(a)
      const { path } = present(a.doc.folder.logs()[0])
      pass(5)
      writeFileSync(path, Buffer.alloc(64, 7))
      pass(120)
      expect(logDays(a, a)).toEqual([HELD_DAY])
    })
  })

  it('stay where the base will not read, and the base is not asked again before the next open', async () => {
    await twoCopies([true, false], ({ a, pass }) => {
      updateBlock(a.ctx, PERSON, HELD, null)
      settled(a)
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const read = vi.spyOn(DocumentFolder.prototype, 'readPack').mockImplementation(() => {
        throw new Error('a pack that will not read')
      })
      pass(120)
      expect(logDays(a, a)).toEqual([HELD_DAY])
      expect(errors.mock.calls.flat().join(' ')).toContain('could not be looked at')
      expect(a.doc.baseWaits(), 'nothing waits on it').toBe(false)
      read.mockRestore()
      reopened(a)
      settled(a)
      a.clock.now += DAY
      settled(a)
      expect(logDays(a, a)).toEqual([])
    })
  })
})

describe('a look at a base (#2244)', () => {
  it('reads each base once, whatever is saved and polled after it, and again after a restart only a new one', async () => {
    await twoCopies([true, false], ({ a, b, pass }) => {
      pass(5)
      const packs = present(a.doc.folder.latestBase()).packs
      const read = vi.spyOn(DocumentFolder.prototype, 'readPack')
      pass(20, { each: (day) => void updateBlock(a.ctx, STEP, `Day ${String(day)}`, null) })
      for (const d of [a, b]) reopened(d)
      pass(5)
      expect(read, 'the first base, looked at before').not.toHaveBeenCalled()
      pass(5)
      expect(read, 'the base of day 35, by each').toHaveBeenCalledTimes(2 * packs)
    })
  })

  it('leaves out a bucket that will not open, and gives the rest', async () => {
    await twoCopies([false, true], (p) => {
      const { a, b, sync } = p
      sync.held = (path) => path.includes('/log/')
      updateBlock(b.ctx, PERSON, HELD, null)
      row(b, 'A row of its own')
      p.pass(35, { closed: [a] })
      a.doc.settle()
      const given = () => present(missedRecords(a.doc.folder, a.doc.store)).records.map(([bucket]) => bucket)
      const all = given()
      expect(all.length).toBeGreaterThan(1)
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(loro.LoroDoc, 'fromSnapshot').mockImplementationOnce(() => {
        throw new Error('a bucket that will not open')
      })
      expect(given()).toEqual(all.slice(1))
      expect(errors.mock.calls.flat().join(' ')).toContain(`bucket ${String(all[0])} of a base could not be opened`)
    })
  })
})

/** `a` takes what the base holds as the jobs process does, then lands it. */
function landed(a: Device, b: Device): void {
  expect(a.doc.takeBytesWaiting()).toBeGreaterThan(0)
  expect(a.doc.takeImportAsk().from).toBe(b.doc.identity.name)
  expect(importAsJob(a)).toBe(true)
  expect(a.doc.beginTakeApply()).toBe(true)
  while (!a.doc.takeStep().done) continue
  settled(a)
}

describe('a computer closed for longer than a log is kept (#2244)', () => {
  it.each([
    [
      'in one pass',
      (a: Device) => {
        exchange([a])
      },
    ],
    ['through the import job', landed],
  ])('takes from the base what the logs no longer hold, %s', async (_how, take) => {
    await twoCopies([false, true], (p) => {
      const { a, b, sync } = p
      updateBlock(a.ctx, DETAIL, 'Written before the long absence', null)
      settled(a)
      crossed({ sync, open: [a, b] })
      reopened(a, () => {
        const rows: string[] = []
        for (let day = 5; day <= 130; day += 5) {
          for (const d of [a, b]) d.clock.now += 5 * DAY
          if (day <= 20) rows.push(row(b, `Row of day ${String(day)}`))
          if (day === 10) updateBlock(b.ctx, PERSON, HELD, null)
          settled(b)
        }
        sync.step()
        expect(logDays(b, b), "the absence's first logs").toEqual([])
      })
      expect(content(a, PERSON)).toBe('Ana')
      expect(a.doc.inStep(), 'a base it has not taken from').toBe(false)
      take(a, b)
      expect(content(a, PERSON)).toBe(HELD)
      expect([a.doc.inStep(), a.doc.baseWaits()]).toEqual([true, false])
      crossed({ sync, open: [a, b] })
      same(a, b, 'back after 130 days')
    })
  })

  it('both closed for months, each with edits the other never got: they read alike once open', async () => {
    await twoCopies([true, false], (p) => {
      const { a, b, sync } = p
      sync.up = false
      updateBlock(a.ctx, DETAIL, "The first computer's last edit", null)
      updateBlock(b.ctx, PERSON, HELD, null)
      for (const d of [a, b]) settled(d)
      for (const d of [a, b])
        reopened(d, () => {
          d.clock.now += 120 * DAY
        })
      for (const d of [a, b]) settled(d)
      sync.up = true
      p.pass(10)
      expect([content(a, PERSON), content(b, DETAIL)]).toEqual([HELD, "The first computer's last edit"])
      same(a, b, 'after 130 days')
      p.pass(130)
      same(a, b, 'after 260 days')
    })
  })
})

describe('a base this computer has not taken from (#2244)', () => {
  it('stays as this computer writes its own, since the logs it stands for are gone, and goes once taken', async () => {
    await twoCopies([true, true], (p) => {
      const { a, b, sync } = p
      heldBack(p)
      // Cut off from each other, both write the files and the base; the log held back goes on its own base's account.
      sync.up = false
      p.pass(95)
      expect(logDays(b, b)).not.toContain(HELD_DAY)
      const theirs = present(b.doc.folder.latestBase()).version
      sync.up = true
      sync.step()
      // Its next base is due before it looks at the other's.
      for (const d of [a, b]) d.clock.now += 35 * DAY
      a.doc.saved()
      a.doc.settle()
      expect(bases(a), 'kept beside the new one').toContain(theirs)
      expect(content(a, PERSON)).toBe('Ana')
      b.role.writes = false
      p.pass(5)
      expect(content(a, PERSON)).toBe(HELD)
      same(a, b, 'joined again')
      p.pass(70)
      expect(bases(a)).toHaveLength(1)
      expect(bases(a)).not.toContain(theirs)
      same(a, b, 'months later')
    })
  })
})

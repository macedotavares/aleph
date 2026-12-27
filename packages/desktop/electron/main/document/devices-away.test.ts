// Another device's log that a sync service keeps online only (backlog #1392, docs/plans/seeding-rejoin-follow-ups.md,
// step 4): iCloud's placeholder on macOS 13, or a dataless file on macOS 14 and later. A take asks for it and takes it
// once it is back; nothing reads it here, since a read would download it inside the reader. A log heard before it was
// evicted is left alone, and a past day's own log kept online only is not folded. This computer's own log of the day kept
// online only is never written (#2099): the records go into the log of the day after it, and every row reaches the other
// computer and stays, through restarts, a clock set back, a new computer and more logs freed than a day has room for.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { HOME_BLOCK_ID, hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { renderTrash } from '../org-sync/trash-render.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from '../platform.js'
import { createBlock, updateBlock } from '../services/block-edits.js'
import { positionAfterLast } from '../services/positions.js'
import { WorkspaceDocument } from './document.js'
import { exchange, reopened, same, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { download, evict, placeholderOf } from '../../../test-support/icloud-placeholders.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../../test-support/dataless-files.js'
import { PERSON } from '../../../test-support/writer-workspace.js'

vi.mock('node:fs', async (original) => (await import('../../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('../platform.js', async (original) => ({
  ...(await original<typeof import('../platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
})

afterEach(() => {
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
})

const WRITTEN = 'Written on the first, then kept online only'
const content = (d: Device, id: string) => d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
/** A turn: `askAway` sends the files met in one turn together. */
const aTurn = () => Promise.resolve()

/** The first device writes once and settles; its newest log. */
function written(a: Device): string {
  updateBlock(a.ctx, PERSON, WRITTEN, null)
  settled(a)
  const log = a.doc.folder.logs().at(-1)
  if (log === undefined) throw new Error('the first device wrote no log')
  return log.path
}

describe("another device's log a sync service keeps online only (#1392)", () => {
  // iCloud is asked for the log; Nextcloud can't be asked, and its log is taken once the client brings it back (#1942).
  for (const service of ['iCloud', 'Nextcloud'] as const) {
    it(`another device's log ${service} keeps online only is ${service === 'iCloud' ? 'asked for' : 'asked of no one'}, and taken once back`, async () => {
      await withDevices(async (a, b) => {
        const log = written(a)
        evict(log, service)
        exchange([a, b])
        await aTurn()
        expect(content(b, PERSON), 'the write, before its log is back').not.toBe(WRITTEN)
        expect(vi.mocked(askCloudForFile).mock.calls.flat().includes(log)).toBe(service === 'iCloud')
        expect(b.doc.inStep(), 'a log kept online only still waits').toBe(false)
        download(log)
        exchange([a, b])
        expect(content(b, PERSON)).toBe(WRITTEN)
      })
    })
  }

  it('a log heard and then evicted is left alone', async () => {
    await withDevices(async (a, b) => {
      const log = written(a)
      exchange([a, b])
      expect(content(b, PERSON)).toBe(WRITTEN)
      evict(log)
      exchange([a, b])
      await aTurn()
      expect(askCloudForFile).not.toHaveBeenCalled()
      expect(b.doc.inStep()).toBe(true)
    })
  })

  it("a past day's own log kept online only is not folded, and the upkeep goes on", async () => {
    await withDevices(async (a) => {
      const log = written(a)
      makeDataless(log)
      const errors = vi.spyOn(console, 'error')
      try {
        // The next day: yesterday's log would be folded, one update a bucket.
        a.clock.now += 24 * 3600 * 1000
        updateBlock(a.ctx, PERSON, 'Written the next day', null)
        settled(a)
        await aTurn()
        expect(downloadReads(log), 'a read here downloads the log inside the process').toBe(0)
        expect(isMadeDataless(log), 'the log, still kept online only').toBe(true)
        expect(errors).not.toHaveBeenCalled()
      } finally {
        errors.mockRestore()
      }
    })
  })

  it("another device's dataless log is asked for by a read of its own, nothing here reads it, and it is taken once down", async () => {
    await withDevices(async (a, b) => {
      const log = written(a)
      makeDataless(log)
      exchange([a, b])
      await aTurn()
      expect(content(b, PERSON)).not.toBe(WRITTEN)
      expect(downloadByReading).toHaveBeenCalledWith(log)
      expect(downloadReads(log)).toBe(0)
      materialize(log)
      exchange([a, b])
      expect(content(b, PERSON)).toBe(WRITTEN)
      expect(existsSync(placeholderOf(log))).toBe(false)
    })
  })
})

const DAY = 24 * 3600 * 1000
const placedUnder = (d: Device, id: string) => d.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(id)
/** A row at the end of Home on `d`. */
const row = (d: Device, text: string) => createBlock(d.ctx, text, null, HOME_BLOCK_ID, positionAfterLast(d.ctx.db, HOME_BLOCK_ID)).block.id
const newest = (d: Device) => present(d.doc.folder.logs().at(-1))
/** Whether each has taken the other's log as far as it goes. */
const holdEachOther = (a: Device, b: Device) => a.doc.holds(b.doc.heardVersion()) && b.doc.holds(a.doc.heardVersion())
/** `a` writes and saves, both take it, and the service frees the log it went into: that log. */
function wroteAndFreed(a: Device, b: Device): string {
  updateBlock(a.ctx, PERSON, 'Written before the log was freed', null)
  settled(a)
  exchange([a, b])
  const log = newest(a).path
  evict(log, 'Nextcloud')
  return log
}
/** Each day of `days` on both computers: a write on the first, and both alike after it. */
function daysOn(a: Device, b: Device, days: number): void {
  for (let day = 1; day <= days; day++) {
    for (const d of [a, b]) d.clock.now += DAY
    updateBlock(a.ctx, PERSON, `Written ${String(day)} days later`, null)
    settled(a)
    exchange([a, b])
    same(a, b, `${String(day)} days later`)
  }
}

/** `fn` with a computer new to `a`'s folder: an index from the files `a` saves, and no document until it opens. */
async function joining(a: Device, fn: (c: Device) => void | Promise<void>): Promise<void> {
  const saved = renderWorkspace(a.ctx.db)
  const folder = a.doc.folder.folder
  const dir = join(folder, '..', 'c')
  const zone = hostTimeZone()
  const db = openDatabase(dir)
  loadWorkspace(db, saved.text, { zone, trash: renderTrash(a.ctx.db, saved.written).text })
  const clock = { now: a.clock.now }
  const doc = new WorkspaceDocument(db, { dir, folder, zone, later: () => {}, now: () => clock.now, writes: () => false })
  try {
    doc.open()
    doc.settle()
    await fn({ ctx: { db, requestOrgSync: () => {} }, doc, clock, role: { writes: false }, dir })
  } finally {
    doc.close()
    db.close()
  }
}

describe.each([
  ['the computer that does not write the files', [false, true] as const],
  ['the computer that writes the files', [true, false] as const],
])('own log of the day under a placeholder, on %s (#2099)', (_name, writes) => {
  for (const service of ['Nextcloud', 'ownCloud', 'iCloud'] as const) {
    it(`every row reaches the other computer, through restarts of either, and no file is made beside ${service}’s placeholder`, async () => {
      await withDevices((a, b) => {
        updateBlock(a.ctx, PERSON, 'Written before the log was freed', null)
        settled(a)
        exchange([a, b])
        const log = newest(a).path
        evict(log, service)
        const one = row(a, 'Buy oat milk')
        settled(a)
        expect(existsSync(log), 'a log made beside the placeholder').toBe(false)
        expect(existsSync(placeholderOf(log, service))).toBe(true)
        expect(a.doc.store.owesLog()).toBe(false)
        b.doc.take()
        settled(b)
        expect(placedUnder(b, one)).toEqual([HOME_BLOCK_ID])
        // The first quits and opens again, a second row; then the other does.
        reopened(a)
        const two = row(a, 'Call the plumber')
        settled(a)
        reopened(b)
        b.doc.take()
        settled(b)
        expect(placedUnder(b, two)).toEqual([HOME_BLOCK_ID])
        // The service brings the log back: nothing more goes into it.
        download(log)
        const back = statSync(log).size
        const three = row(a, 'Return the library books')
        settled(a)
        expect(statSync(log).size).toBe(back)
        exchange([a, b])
        expect(placedUnder(b, three)).toEqual([HOME_BLOCK_ID])
        same(a, b, 'after the log came back')
        expect(holdEachOther(a, b)).toBe(true)
        // The next day the first log folds, and the day after the second does; both stay alike.
        daysOn(a, b, 2)
        expect(holdEachOther(a, b)).toBe(true)
      }, writes)
    })
  }

  it('freed twice in a day: the log after the next, and every row arrives', async () => {
    await withDevices((a, b) => {
      const log = wroteAndFreed(a, b)
      const one = row(a, 'Buy oat milk')
      settled(a)
      exchange([a, b])
      const next = newest(a).path
      expect(next).not.toBe(log)
      evict(next, 'Nextcloud')
      const two = row(a, 'Call the plumber')
      settled(a)
      exchange([a, b])
      expect([placedUnder(b, one), placedUnder(b, two)]).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID]])
      same(a, b, 'freed twice')
    }, writes)
  })

  it('the clock goes back a day while the log is dated ahead: every row arrives, through restarts, and once the old log is back', async () => {
    await withDevices((a, b) => {
      const log = wroteAndFreed(a, b)
      const one = row(a, 'Buy oat milk')
      settled(a)
      expect(existsSync(log), 'a log made beside the placeholder').toBe(false)
      const { day, path } = newest(a)
      a.clock.now -= DAY
      reopened(a)
      const two = row(a, 'Call the plumber')
      settled(a)
      expect(
        a.doc.folder.logs().map((l) => l.path),
        'it goes on in the log dated ahead',
      ).toEqual([log, path])
      expect(newest(a).day).toBe(day)
      reopened(b)
      exchange([a, b])
      download(log)
      const back = statSync(log).size
      const three = row(a, 'Return the library books')
      settled(a)
      reopened(a)
      exchange([a, b])
      expect(statSync(log).size, 'the old log, as it came back').toBe(back)
      expect([one, two, three].map((id) => placedUnder(b, id))).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID], [HOME_BLOCK_ID]])
      same(a, b, 'after the log came back')
      daysOn(a, b, 4)
      expect(holdEachOther(a, b)).toBe(true)
    }, writes)
  })

  it('a new computer joins the base while the old log is away, and holds every row', async () => {
    await withDevices(async (a, b) => {
      const first = present(a.doc.folder.latestBase()).version
      const old = wroteAndFreed(a, b)
      const one = row(a, 'Buy oat milk')
      settled(a)
      exchange([a, b])
      // A month on the writer makes a base again, with the old log still away; then that day's log is freed too.
      for (const d of [a, b]) d.clock.now += 32 * DAY
      const today = wroteAndFreed(a, b)
      expect(present(a.doc.folder.latestBase()).version, 'the base, made again').not.toBe(first)
      const two = row(a, 'Call the plumber')
      settled(a)
      expect([existsSync(old), existsSync(today)], 'a log made beside a placeholder').toEqual([false, false])
      exchange([a, b])
      await joining(a, (c) => {
        expect(c.doc.joined, 'it joined the base').not.toBeNull()
        exchange([a, b, c])
        const all = () => {
          for (const d of [a, b, c]) expect([one, two].map((id) => placedUnder(d, id))).toEqual([[HOME_BLOCK_ID], [HOME_BLOCK_ID]])
          same(a, c, 'the new computer')
          same(a, b, 'the other computer')
        }
        all()
        for (const log of [old, today]) download(log)
        exchange([a, b, c])
        all()
      })
    }, writes)
  })

  it('freed at every write: the ninth row waits past the limit, through a restart, and is written the next day', async () => {
    await withDevices((a, b) => {
      const rows: string[] = []
      for (let n = 1; n <= 9; n++) {
        rows.push(row(a, `Row ${String(n)} of the shopping list`))
        settled(a)
        exchange([a, b])
        const log = newest(a)
        if (log.away === undefined) evict(log.path, 'Nextcloud')
      }
      const ninth = present(rows.at(-1))
      const dir = dirname(newest(a).path)
      expect(
        readdirSync(dir).filter((f) => !f.endsWith('.nextcloud')),
        'a log made beside a placeholder',
      ).toEqual([])
      expect(readdirSync(dir)).toHaveLength(8)
      expect(rows.map((id) => placedUnder(b, id).length)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 0])
      expect(a.doc.store.owesLog(), 'the ninth row waits').toBe(true)
      reopened(a)
      settled(a)
      expect(a.doc.store.owesLog(), 'the ninth row waits after a restart').toBe(true)
      expect(placedUnder(a, ninth)).toEqual([HOME_BLOCK_ID])
      for (const d of [a, b]) d.clock.now += DAY
      settled(a)
      expect(a.doc.store.owesLog()).toBe(false)
      exchange([a, b])
      expect(rows.map((id) => placedUnder(b, id))).toEqual(rows.map(() => [HOME_BLOCK_ID]))
      same(a, b, 'the next day')
    }, writes)
  })
})

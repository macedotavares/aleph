// A log another computer already read, put back shorter or with other bytes (backlog #2101): a sync service lands an
// older copy of a day's log over the one that was read. How far it was read then names a place in bytes that are gone,
// so the log is read again from its start, once, and what is appended to it later arrives as ever. A record read twice
// reads as nothing new.

import { describe, expect, it, vi } from 'vitest'
import { readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { hostTimeZone, present } from '@aleph/shared'
import { updateBlock } from '../services/block-edits.js'
import type { LogFile } from './folder.js'
import { differences, documentState } from './test-support.js'
import { exchange, reopened, same, settled, withDevices, type Device } from '../../../test-support/devices.js'
import { importAsJob } from '../../../test-support/take-job.js'
import { PERSON, PROJECT, STEP } from '../../../test-support/writer-workspace.js'

const DAY_MS = 24 * 3600 * 1000
const LONG = 'Buy oat milk, rye bread and a jar of plum jam on the way home'

const content = (d: Device, id: string) => d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
const logOf = (d: Device): LogFile => present(d.doc.folder.logs().at(-1))
/** How far `b` read `a`'s log of the day. */
const heardOf = (b: Device, a: Device) => present(b.doc.store.heard(a.doc.folder.device, logOf(a).day))

/** `id`'s text edited on `d`, and in its log. */
function edited(d: Device, id: string, text: string): void {
  updateBlock(d.ctx, id, text, null)
  settled(d)
}

/** Three edits of `a`'s that `b` reads to the end; the log's bytes as they stood after the first. */
function readToItsEnd(a: Device, b: Device): Buffer {
  edited(a, PERSON, 'Call the plumber')
  const older = readFileSync(logOf(a).path)
  edited(a, STEP, LONG)
  edited(a, PROJECT, 'Repaint the garden shed')
  exchange([a, b])
  expect(heardOf(b, a).offset).toBe(logOf(a).size)
  return older
}

/** The bytes a log of one edit of `a`'s holds, `id`'s, with nothing before it. */
function logWithOnly(a: Device, id: string, text: string): Buffer {
  const { path } = logOf(a)
  const before = readFileSync(path)
  edited(a, id, text)
  return Buffer.concat([before.subarray(0, 16), readFileSync(path).subarray(before.length)])
}

/** How many times `d` reads a log's records while `fn` runs. */
function readsOf(d: Device, fn: () => void): number {
  const reads = vi.spyOn(d.doc.folder, 'readLogFrom')
  fn()
  const n = reads.mock.calls.length
  reads.mockRestore()
  return n
}

/** `b` takes what waits as the jobs process does, then lands it. */
function landTaken(b: Device): void {
  if (!importAsJob(b)) return
  expect(b.doc.beginTakeApply()).toBe(true)
  while (!b.doc.takeStep().done) continue
}

/** `b` takes in one pass, or through the jobs process. */
const TAKES: Array<[string, (b: Device) => unknown]> = [
  ['in one pass', (b) => b.doc.take()],
  ['through the import job', landTaken],
]

describe.each([
  ["a computer that doesn't write the files", false],
  ['the computer that writes the files', true],
])('a log put back shorter, read by %s (#2101)', (_name, writes) => {
  const both = (fn: (a: Device, b: Device) => void) => withDevices(fn, [!writes, writes])

  it.each(TAKES)('takes every record of a shorter log, and what is appended to it later, %s', async (_how, take) => {
    await both((a, b) => {
      readToItsEnd(a, b)
      const long = logOf(a).size
      writeFileSync(logOf(a).path, logWithOnly(a, PERSON, 'Water the tomatoes'))
      const short = logOf(a)
      expect(short.size).toBeLessThan(long)

      take(b)
      expect(content(b, PERSON)).toBe('Water the tomatoes')
      expect(heardOf(b, a)).toEqual({ size: short.size, mtime: short.mtime, offset: short.size, folded: 0 })

      edited(a, STEP, 'Post the parcel')
      expect(logOf(a).size, 'the log is still shorter than the one it replaced').toBeLessThan(long)
      take(b)
      expect(content(b, STEP)).toBe('Post the parcel')
      exchange([a, b])
      same(a, b, 'after')
    })
  })

  it('takes nothing new from an older copy, then what is appended to it, with a restart between', async () => {
    await both((a, b) => {
      const older = readToItsEnd(a, b)
      const long = logOf(a).size
      const before = documentState(b.doc.store)
      reopened(b, () => {
        writeFileSync(logOf(a).path, older)
      })

      const applied = b.doc.take()
      expect([applied?.blocks, applied?.lists, applied?.settings]).toEqual([[], 0, 0])
      expect(differences(documentState(b.doc.store), before)).toEqual([])
      expect(content(b, STEP), 'an edit the older copy lacks stays').toBe(LONG)
      expect(heardOf(b, a).offset).toBe(older.length)

      reopened(b)
      edited(a, STEP, 'Post the parcel')
      expect(logOf(a).size).toBeLessThan(long)
      b.doc.take()
      expect(content(b, STEP)).toBe('Post the parcel')
      exchange([a, b])
      same(a, b, 'after')
    })
  })

  it('writes nothing back, and keeps no copy of a text both computers edited, for a log read twice', async () => {
    await both((a, b) => {
      const older = readToItsEnd(a, b)
      edited(b, PERSON, 'Call the electrician')
      const logged = logOf(b).size
      const rows = b.ctx.db.prepare('SELECT count(*) FROM blocks').pluck().get()
      writeFileSync(logOf(a).path, older)
      b.doc.take()
      settled(b)
      expect(content(b, PERSON)).toBe('Call the electrician')
      expect(b.ctx.db.prepare('SELECT count(*) FROM blocks').pluck().get()).toBe(rows)
      expect(logOf(b).size).toBe(logged)
      exchange([a, b])
      same(a, b, 'after')
    })
  })

  it('says how much of it waits, and reads it once', async () => {
    await both((a, b) => {
      const older = readToItsEnd(a, b)
      expect(b.doc.takeBytesWaiting()).toBe(0)
      writeFileSync(logOf(a).path, older)
      expect(b.doc.takeBytesWaiting(), 'the whole log waits').toBe(older.length)
      expect(b.doc.inStep()).toBe(false)
      b.doc.take()
      expect(b.doc.takeBytesWaiting()).toBe(0)
      expect(b.doc.inStep()).toBe(true)
      expect(
        readsOf(b, () => {
          expect(b.doc.takeBytesWaiting()).toBe(0)
          expect(b.doc.take()).toBeNull()
        }),
        'a log that has not changed is not read',
      ).toBe(0)

      edited(a, STEP, 'Post the parcel')
      expect(b.doc.takeBytesWaiting(), 'only what was appended waits').toBe(logOf(a).size - older.length)
    })
  })

  it('takes a log of other bytes that has grown past where it was read', async () => {
    await both((a, b) => {
      readToItsEnd(a, b)
      const read = heardOf(b, a).offset
      // One record that starts before the place `b` had read to and ends after it.
      const other = logWithOnly(a, PERSON, 'Sweep the porch and '.repeat(60))
      expect(other.length).toBeGreaterThan(read)
      writeFileSync(logOf(a).path, other)
      expect(b.doc.takeBytesWaiting()).toBe(other.length)
      b.doc.take()
      expect(content(b, PERSON)).toBe(content(a, PERSON))
      expect(heardOf(b, a).offset).toBe(other.length)
      edited(a, STEP, 'Post the parcel')
      b.doc.take()
      expect(content(b, STEP)).toBe('Post the parcel')
      exchange([a, b])
      same(a, b, 'after')
    })
  })

  it('claims no more of a shorter log than it read, and holds what was named before once the day is over', async () => {
    await both((a, b) => {
      const older = readToItsEnd(a, b)
      const { day } = logOf(a)
      const device = a.doc.folder.device
      const named = a.doc.heardVersion()
      expect(b.doc.holds(named)).toBe(true)
      writeFileSync(logOf(a).path, older)
      b.doc.take()
      expect(b.doc.heardVersion()[device]).toEqual([day, older.length])
      expect(b.doc.store.heardTo(device, day, older.length)).toBe(true)
      expect(b.doc.holds(a.doc.heardVersion()), 'what the log holds now').toBe(true)
      expect(b.doc.holds(named), 'a place the log no longer reaches').toBe(false)

      // The next day's log, or the day folded, holds it: the wait has an end.
      a.clock.now += DAY_MS
      edited(a, STEP, 'Post the parcel')
      b.doc.take()
      expect(b.doc.holds(named)).toBe(true)
    })
  })
})

describe('a log changed by its own computer, as before (#2101)', () => {
  it('reads a folded day whole once, and an emptied log as nothing, then what comes after', async () => {
    await withDevices((a, b) => {
      readToItsEnd(a, b)
      const folder = a.doc.folder
      const { path } = logOf(a)
      const { records, seed } = folder.readLog(path)
      folder.writeFolded(path, records, seed)
      b.doc.take()
      expect(heardOf(b, a)).toMatchObject({ offset: statSync(path).size, folded: 1 })
      expect(readsOf(b, () => b.doc.take())).toBe(0)

      folder.retireLogs(a.clock.now, hostTimeZone(), seed)
      b.doc.take()
      expect(heardOf(b, a)).toMatchObject({ offset: 16, folded: 1 })
      edited(a, PERSON, 'Water the tomatoes')
      b.doc.take()
      expect(content(b, PERSON)).toBe('Water the tomatoes')
    })
  })

  it('reads a log touched and not changed as nothing waiting', async () => {
    await withDevices((a, b) => {
      readToItsEnd(a, b)
      const { path } = logOf(a)
      const bytes = readFileSync(path)
      // Records that landed and were cut back after the disk refused the rest: the same bytes, at a later time.
      writeFileSync(path, bytes)
      utimesSync(path, new Date(), new Date(Date.now() + 5_000))
      expect(b.doc.takeBytesWaiting()).toBe(0)
      expect(b.doc.take()).toBeNull()
      expect(heardOf(b, a).offset).toBe(bytes.length)
    })
  })
})

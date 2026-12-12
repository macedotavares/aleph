// A change of many headings made outside Aleph, in a session (EA15b part 4,
// step 7, docs/plans/ea15-the-budgets.md): its reload runs through the write
// line in slices, as a large write of your own does, one transaction held
// open across ticks. The event loop turns between two slices, and the index
// ends as a load of the folder builds it; a row typed meanwhile waits its
// turn, and its save lands after; a row typed before the file changed has
// its save find the change first, and that save's own reload lands in slices
// too (EA15b part 4b, E59); a try that needs another file asks before its
// first write, and the second try lands in a task of its own, the line held
// from the first try's end to the landing (a reload in turns), whether it
// writes many headings or a few; a need only a step can find (a field
// renamed outside) rolls its try back whole, and the next one lands;
// a quit in the middle finishes it, lands it, and the next open
// finds the folder and the index agreeing; and a file that changes again
// while the slices run is never written over (LR1).
//
// On `long-write.test.ts`'s harness: the clock is the test's, a slice is one
// step with 5 ms between two (`ALEPH_SLICE_MS=0`, `ALEPH_SLICE_PAUSE_MS=5`),
// and a reload of 20 headings or more is long (`ALEPH_LONG_ROWS=20`). The
// watch's poll finds the files changed, every 5 s of that clock.
//
// A case fails on either of the app's own checks it turns on (`divergence()`): the files the saves wrote against a
// full render of the folder, and each reload by heading against a fresh load of the files (`ALEPH_VERIFY_RELOAD`).
// They hold the session to the same serializer and the same load, so a change to either, made alike on both sides,
// passes them (test audit MD11). What the serializer writes is held by the cases that write an expected text (org's
// round trips, and org-sync's serialize-canonical, bare-link-lines, row-ids-and-times and emacs-roundtrip); what the
// load builds by load-version.test.ts's digest of every table.

import { afterAll, afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { present, type WorkspaceReload } from '@aleph/shared'
import { serializeWorkspace } from './org-sync/sync.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/block-edits.js'
import { inLine } from './services/write-line.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

const env = vi.hoisted(() => {
  const names = ['ALEPH_LONG_ROWS', 'ALEPH_SLICE_MS', 'ALEPH_SLICE_PAUSE_MS', 'ALEPH_VERIFY_RELOAD'] as const
  const was = Object.fromEntries(names.map(name => [name, process.env[name]]))
  process.env['ALEPH_LONG_ROWS'] = '20'
  process.env['ALEPH_SLICE_MS'] = '0'
  process.env['ALEPH_SLICE_PAUSE_MS'] = '5'
  // Every reload by heading is held to a fresh load of the files (`reload-divergence.log`).
  process.env['ALEPH_VERIFY_RELOAD'] = '1'
  return { names, was }
})

/** Called each time the session asks for its windows: at every change set, and when every window is told to read everything. */
const windows = vi.hoisted(() => ({ asked: null as (() => void) | null }))

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => {
      windows.asked?.()
      return []
    },
  },
}))

const NOTE = 'fe000000-0000-4000-a000-000000000001'
const ZED = 'fe000000-0000-4000-a000-000000000002'
const PAGE = 'fe000000-0000-4000-a000-000000000003'
const SEE = 'fe000000-0000-4000-a000-000000000004'
const MOODY = 'fe000000-0000-4000-a000-000000000005'
const MOOD = 'fe000000-0000-4000-a000-000000000006'
const stamp = '[2026-10-08 Thu 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n${extra}:END:\n`
const outsideId = (n: number) => `fe100000-0000-4000-a000-${String(n).padStart(12, '0')}`
/**
 * Home with a note, Zed and a row holding a value of the field mood; a
 * Library page of October whose row links Zed; and the field under
 * Properties: three files.
 */
const ORG =
  `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A note worth keeping\n${drawer(NOTE)}*** Zed\n${drawer(ZED)}` +
  `*** A row in a mood\n${drawer(MOODY, ':mood: calm\n')}` +
  `** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A page that names Zed\n${drawer(PAGE)}**** See [[id:${ZED}][Zed]]\n${drawer(SEE)}` +
  `** Properties\n${drawer(PROPERTIES_BLOCK_ID)}*** mood\n${drawer(MOOD, ':TYPE: free\n')}`

let root: string
let session: WorkspaceSession | null = null
let heard: WorkspaceReload[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-long-reload-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  heard = []
  windows.asked = null
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})

afterEach(() => {
  session?.close()
  session = null
  windows.asked = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

afterAll(() => {
  for (const name of env.names) {
    if (env.was[name] === undefined) delete process.env[name]
    else process.env[name] = env.was[name]
  }
})

const folder = () => join(root, 'workspace')
const app = () => join(root, 'app')
const homePath = () => join(folder(), 'home.org')
const home = () => readFileSync(homePath(), 'utf8')
/** The Library's month the fixture's page is filed in. */
const monthPath = () => join(folder(), 'library', '2026-10.org')
const fieldsPath = () => join(folder(), 'properties.org')

function start(): WorkspaceSession {
  const s = createWorkspaceSession(app(), 'build-1', undefined, r => heard.push(r))
  s.open({ path: homePath(), dir: folder(), status: 'ready' })
  session = s
  return s
}

const ctx = (s: WorkspaceSession) => present(s.getCtx())
const log = (name: string) => existsSync(join(workspaceIndexDir(app(), folder()), name))
/** No reload differed from a load of the files, and no save from a full render. */
const divergence = () => log('reload-divergence.log') || log('org-write-divergence.log')

/** The launch's quiet stretch, then a save of Home's file, which the writer then holds. */
async function settle(s: WorkspaceSession): Promise<void> {
  await vi.advanceTimersByTimeAsync(70_000)
  updateBlock(ctx(s), NOTE, 'A note, typed', null)
  await vi.advanceTimersByTimeAsync(1_500)
}

/** `n` rows as an editor outside Aleph writes them under Home: with their ids and times, their ids alone, or bare. */
function rows(n: number, drawers: 'whole' | 'id' | 'none', from = 1): string {
  const stars = present(present(/^(\*+) A note, typed$/mu.exec(home()))[1])
  let text = ''
  for (let i = from; i < from + n; i++) {
    text += `${stars} outside row ${i}\n`
    if (drawers === 'whole') text += drawer(outsideId(i))
    if (drawers === 'id') text += `:PROPERTIES:\n:ID: ${outsideId(i)}\n:END:\n`
  }
  return text
}

/** The rows of the tables a reload writes, in a stable order. */
function tables(db: Database): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const table of ['blocks', 'placements', 'block_places', 'block_links', 'block_tags', 'trash']) {
    out[table] = (db.prepare(`SELECT * FROM "${table}"`).all() as object[]).map(r => JSON.stringify(r)).sort()
  }
  return out
}

/** The clock moved until the watch has found the files changed and the reload's first slice has run. */
async function untilSlicing(s: WorkspaceSession): Promise<void> {
  for (let ms = 0; ms < 8_000 && !ctx(s).db.inTransaction; ms += 50) await vi.advanceTimersByTimeAsync(50)
  expect(ctx(s).db.inTransaction).toBe(true)
}

/**
 * The clock moved, a millisecond at a time, until a reload's first try has
 * asked for another file: the line is held for its turns, and nothing is
 * written yet.
 */
async function untilInTurns(s: WorkspaceSession): Promise<void> {
  for (let ms = 0; ms < 8_000 && !present(ctx(s).line).busy; ms++) await vi.advanceTimersByTimeAsync(1)
  expect(present(ctx(s).line).busy).toBe(true)
  expect(ctx(s).db.inTransaction).toBe(false)
  expect(heard).toHaveLength(0)
}

/** The clock moved until the reload's last slice has committed. */
async function untilLanded(s: WorkspaceSession): Promise<void> {
  for (let ms = 0; ms < 20_000 && (ctx(s).db.inTransaction || heard.length === 0); ms += 50) await vi.advanceTimersByTimeAsync(50)
  expect(ctx(s).db.inTransaction).toBe(false)
}

const outsideIn = (text: string) => [...text.matchAll(/^\*+ outside row \d+$/gmu)].length
const outsideRows = (s: WorkspaceSession) => ctx(s).db.prepare("SELECT COUNT(*) FROM blocks WHERE content LIKE 'outside row %'").pluck().get() as number
const logged = (spy: MockInstance, line: RegExp) => spy.mock.calls.filter((call: unknown[]) => line.test(String(call[0]))).length
const LARGE = /^\[org\] a large write \(outside, (\d+)\) ran in (\d+) slices over/u
const RELOADED = /^\[org\] reloaded 1 file by heading .*, in slices\)$/u

describe('a change of many headings made outside Aleph', () => {
  it('lands in slices, the event loop turning between them, and the index is what a load of the folder builds', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const spy = vi.spyOn(console, 'log')
    writeFileSync(homePath(), home() + rows(60, 'whole'))
    const found = home()
    await untilSlicing(s)
    // Its first slice ran in the watch's own task: the transaction is open, and a call made now waits.
    expect(present(ctx(s).line).busy).toBe(true)
    expect(heard).toHaveLength(0)
    // A timer of the test's own, every millisecond: it runs between two slices.
    let between = 0
    const counting = setInterval(() => {
      if (db.inTransaction) between++
    }, 1)
    await untilLanded(s)
    clearInterval(counting)
    expect(between).toBeGreaterThan(100)
    // One large write, of kind `outside`, its count the 60 headings, a step a slice.
    const large = spy.mock.calls.map(call => LARGE.exec(String(call[0]))).filter(m => m !== null)
    expect(large).toHaveLength(1)
    expect(Number(present(large[0])[1])).toBe(60)
    expect(Number(present(large[0])[2])).toBeGreaterThan(120)
    expect(logged(spy, RELOADED)).toBe(1)
    // The windows heard it once, at its end, with its count.
    expect(heard).toHaveLength(1)
    expect(heard[0]).toMatchObject({ headings: 61, conflicts: 0 })
    expect(outsideRows(s)).toBe(60)
    // The file as found is never written over, and the index renders what the folder holds.
    expect(home()).toBe(found)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
    // Held to a fresh load of the files as it landed, and by the idle check after.
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
    expect(home()).toBe(found)
  })

  it('a row typed meanwhile waits its turn, and its save lands after, both in the folder', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    writeFileSync(homePath(), home() + rows(60, 'whole'))
    const found = home()
    await untilSlicing(s)
    await vi.advanceTimersByTimeAsync(100)
    expect(ctx(s).db.inTransaction).toBe(true)
    // As the window's call writes it: at its turn in the line.
    let rowsThen = -1
    const typed = inLine(ctx(s), () => {
      rowsThen = outsideRows(s)
      return updateBlock(ctx(s), NOTE, 'Typed meanwhile', null)
    })
    expect(typed).toBeInstanceOf(Promise)
    // Nothing reaches the files while the slices run, past the save's own second of quiet.
    for (let ms = 0; ms < 400; ms += 100) {
      await vi.advanceTimersByTimeAsync(100)
      expect(ctx(s).db.inTransaction ? home() : found).toBe(found)
    }
    await untilLanded(s)
    await typed
    // It ran on the reload whole, and its save holds both.
    expect(rowsThen).toBe(60)
    await vi.advanceTimersByTimeAsync(1_500)
    expect(home()).toContain('* Typed meanwhile\n')
    expect(outsideIn(home())).toBe(60)
    expect(serializeWorkspace(ctx(s).db)).toBe(readFolderText(folder()))
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it("a row typed before a file changes: the save's own reload lands in slices, and both are in the folder", { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const spy = vi.spyOn(console, 'log')
    // A row of the Library's month typed: its save is a second away.
    updateBlock(ctx(s), SEE, `See [[id:${ZED}][Zed]] again`, null)
    await vi.advanceTimersByTimeAsync(800)
    // Home's file changes outside before it. The watch finds a change at its
    // poll, every 5 s of this clock, so the save's timer reaches the folder first.
    writeFileSync(homePath(), home() + rows(60, 'whole'))
    const found = home()
    for (let ms = 0; ms < 400 && !db.inTransaction; ms += 50) await vi.advanceTimersByTimeAsync(50)
    // The save's second came due: its reload is in slices, the transaction open across tasks.
    expect(db.inTransaction).toBe(true)
    expect(present(ctx(s).line).busy).toBe(true)
    expect(heard).toHaveLength(0)
    await untilLanded(s)
    // One large write, of kind `outside`, its count the 60 headings.
    const large = spy.mock.calls.map(call => LARGE.exec(String(call[0]))).filter(m => m !== null)
    expect(large).toHaveLength(1)
    expect(Number(present(large[0])[1])).toBe(60)
    // The unsaved edit reaches the month's file alone: Home's is read with no merge.
    const reloaded = spy.mock.calls.map(call => String(call[0])).filter(line => RELOADED.test(line))
    expect(reloaded).toHaveLength(1)
    expect(reloaded[0]).not.toContain('merged with an unsaved edit')
    expect(heard).toHaveLength(1)
    expect(outsideRows(s)).toBe(60)
    // The save the reload stood in for follows its landing: both edits are in the folder.
    await vi.advanceTimersByTimeAsync(3_000)
    expect(readFileSync(monthPath(), 'utf8')).toContain(`* See [[id:${ZED}][Zed]] again\n`)
    expect(home()).toBe(found)
    expect(outsideIn(home())).toBe(60)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it('a try that needs another file asks before its first write, and the second try lands', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const spy = vi.spyOn(console, 'log')
    // Zed's heading goes, with 30 rows come: the page that links Zed is in a
    // file the first try leaves out, and a stub's label is read from it.
    const without = home().replace(/^\*+ Zed\n:PROPERTIES:\n(?::[^\n]*\n)*?:END:\n/mu, '')
    expect(without).not.toBe(home())
    writeFileSync(homePath(), without + rows(30, 'whole'))
    // The first try asked for the month's file, and ended its task there: the
    // reload goes on in turns, the line held.
    await untilInTurns(s)
    // The event loop turns before the second try: a task of the test's own runs first.
    let between = 0
    setImmediate(() => {
      if (!db.inTransaction && heard.length === 0) between++
    })
    // And a call made now, as a window's is, waits for the landing.
    let rowsThen = -1
    const called = inLine(ctx(s), () => {
      rowsThen = outsideRows(s)
    })
    expect(called).toBeInstanceOf(Promise)
    // What the index held each time the windows were asked for outside a transaction, since the first slice.
    const seen: Array<Record<string, string[]>> = []
    await untilSlicing(s)
    expect(between).toBe(1)
    expect(rowsThen).toBe(-1)
    windows.asked = () => {
      if (!db.inTransaction && seen.length === 0) seen.push(tables(db))
    }
    await untilLanded(s)
    // The write's last task, its checkpoint, tells the windows its end; the line is let go after it.
    await vi.advanceTimersByTimeAsync(50)
    windows.asked = null
    // No try rolled back: the first index the windows read outside a transaction is the one that landed.
    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual(tables(db))
    // The call that waited ran on the reload whole.
    await called
    expect(rowsThen).toBe(30)
    expect(present(ctx(s).line).busy).toBe(false)
    // The second read the Library's month too, and landed: one large write committed.
    expect(logged(spy, LARGE)).toBe(1)
    expect(logged(spy, /^\[org\] reloaded 1 file by heading .* in 2 tries, .*, in slices\)$/u)).toBe(1)
    expect(heard).toHaveLength(1)
    expect(outsideRows(s)).toBe(30)
    // Zed is a row the link makes again, in the Library, as a load makes it.
    expect(db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ZED)).toBe('Zed')
    expect(db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(ZED, LIBRARY_BLOCK_ID)).toBe(1)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
  })

  it('a try whose texts pass a million characters reads its files in one task and compares in the next', { timeout: 60_000 }, async () => {
    // The Library's month holds 6,000 pages more: 0.7 M characters, read whole on both sides once it is asked for.
    const filler = Array.from({ length: 6000 }, (_, i) => `*** Filler page ${i + 1}\n${drawer(`fe200000-0000-4000-a000-${String(i + 1).padStart(12, '0')}`)}`).join('')
    writeFolderText(folder(), ORG.replace('** Properties\n', `${filler}** Properties\n`))
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const spy = vi.spyOn(console, 'log')
    expect(readFileSync(monthPath(), 'utf8').length).toBeGreaterThan(1 << 19)
    // Zed's heading goes, with 30 rows come: the second try reads the month.
    const without = home().replace(/^\*+ Zed\n:PROPERTIES:\n(?::[^\n]*\n)*?:END:\n/mu, '')
    expect(without).not.toBe(home())
    writeFileSync(homePath(), without + rows(30, 'whole'))
    await untilInTurns(s)
    // Turns before the first slice, 5 ms each on this clock: after the first
    // try's ask, between the second try's read and its comparison, and
    // between the pieces of each try's reads and comparison (step 7b).
    const held = Date.now()
    for (let ms = 0; ms < 200 && !db.inTransaction; ms++) {
      expect(present(ctx(s).line).busy).toBe(true)
      await vi.advanceTimersByTimeAsync(1)
    }
    expect(db.inTransaction).toBe(true)
    expect(Date.now() - held).toBeGreaterThan(10)
    expect((Date.now() - held) % 5).toBe(0)
    await untilLanded(s)
    // The write's last task, its checkpoint, logs the large write and lets the line go, a turn after the commit:
    // the commit can end a 50 ms step of the clock and leave its checkpoint to the next (#1554).
    for (let ms = 0; ms < 1_000 && present(ctx(s).line).busy; ms++) await vi.advanceTimersByTimeAsync(1)
    expect(present(ctx(s).line).busy).toBe(false)
    expect(logged(spy, LARGE)).toBe(1)
    expect(logged(spy, /^\[org\] reloaded 1 file by heading .* in 2 tries, .*, in slices\)$/u)).toBe(1)
    expect(outsideRows(s)).toBe(30)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
  })

  it('a short reload that needs a second try lands in its own task, and a save that waited follows', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const spy = vi.spyOn(console, 'log')
    // Zed's heading goes, with 3 rows come: under the 20 headings that make a reload long.
    const without = home().replace(/^\*+ Zed\n:PROPERTIES:\n(?::[^\n]*\n)*?:END:\n/mu, '')
    expect(without).not.toBe(home())
    writeFileSync(homePath(), without + rows(3, 'whole'))
    const found = home()
    // The first try asked for the month's file: the second is a task of its own, the line held until it lands.
    await untilInTurns(s)
    expect(outsideRows(s)).toBe(0)
    // A row typed during the turns, as a window's call writes it: it waits.
    let rowsThen = -1
    const typed = inLine(ctx(s), () => {
      rowsThen = outsideRows(s)
      return updateBlock(ctx(s), NOTE, 'Typed during the turns', null)
    })
    expect(typed).toBeInstanceOf(Promise)
    for (let ms = 0; ms < 2_000 && heard.length === 0; ms++) await vi.advanceTimersByTimeAsync(1)
    expect(heard).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(50)
    await typed
    // It ran on the reload landed, and the line is free again.
    expect(rowsThen).toBe(3)
    expect(present(ctx(s).line).busy).toBe(false)
    // No large write: the second try's few headings were written in one go, in its task.
    expect(logged(spy, LARGE)).toBe(0)
    expect(logged(spy, /^\[org\] reloaded 1 file by heading .* in 2 tries, /u)).toBe(1)
    expect(outsideRows(s)).toBe(3)
    expect(db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(ZED, LIBRARY_BLOCK_ID)).toBe(1)
    // The row's save follows: both are in the folder.
    await vi.advanceTimersByTimeAsync(3_000)
    expect(home()).toContain('* Typed during the turns\n')
    expect(outsideIn(home())).toBe(3)
    expect(home()).not.toBe(found)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it('a need only a step can find rolls the try back, and the next one lands', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const before = tables(db)
    const spy = vi.spyOn(console, 'log')
    // In one go: the field's heading renamed in its file, and 30 rows come to
    // Home. What a drawer's key names is known once the definitions are
    // written, so the step after them asks for every file.
    const fields = readFileSync(fieldsPath(), 'utf8')
    const renamed = fields.replace(/^(\*+) mood$/mu, '$1 temper')
    expect(renamed).not.toBe(fields)
    writeFileSync(fieldsPath(), renamed)
    writeFileSync(homePath(), home() + rows(30, 'whole'))
    // What the index held each time the windows were asked for outside a transaction, since the first slice.
    const seen: Array<Record<string, string[]>> = []
    await untilSlicing(s)
    windows.asked = () => {
      if (!db.inTransaction && seen.length === 0) seen.push(tables(db))
    }
    await untilLanded(s)
    windows.asked = null
    // The first try rolled back whole: every window was told to read an index as it was before it.
    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual(before)
    expect(logged(spy, LARGE)).toBe(1)
    expect(logged(spy, /^\[org\] reloaded 2 files by heading .* in [23] tries, .*, in slices\)$/u)).toBe(1)
    expect(heard).toHaveLength(1)
    expect(outsideRows(s)).toBe(30)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
  })

  it('a quit in the middle finishes it and lands it: the folder and the index agree at the next open', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    // Bare rows: the reload gives each its id, and the save after it writes them back.
    writeFileSync(homePath(), home() + rows(60, 'none'))
    await untilSlicing(s)
    await vi.advanceTimersByTimeAsync(100)
    expect(ctx(s).db.inTransaction).toBe(true)
    expect(heard).toHaveLength(0)
    await s.quit(0)
    session = null
    // Landed with the quit: heard once, each row once in the file, with the id the reload gave it.
    expect(heard).toHaveLength(1)
    expect(outsideIn(home())).toBe(60)
    expect([...home().matchAll(/^\*+ outside row \d+\n:PROPERTIES:\n:ID: /gmu)]).toHaveLength(60)
    expect(divergence()).toBe(false)
    const spy = vi.spyOn(console, 'log')
    const again = start()
    // The index was kept as the quit left it, and renders what the folder holds.
    expect(logged(spy, /rebuil|built again/iu)).toBe(0)
    expect(outsideRows(again)).toBe(60)
    expect(serializeWorkspace(ctx(again).db)).toBe(readFolderText(folder()))
    await vi.advanceTimersByTimeAsync(110_000)
    expect(outsideIn(home())).toBe(60)
    expect(divergence()).toBe(false)
  })

  it('a file that changes again while the slices run is never written over', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    // Rows with their ids and no time of making: the save after the reload writes each its `:CREATED:` line.
    writeFileSync(homePath(), home() + rows(60, 'id'))
    await untilSlicing(s)
    await vi.advanceTimersByTimeAsync(100)
    expect(ctx(s).db.inTransaction).toBe(true)
    // The editor outside saves again, one row more, while the first version is still landing.
    writeFileSync(homePath(), home() + rows(1, 'id', 61))
    const later = /^\*+ outside row 61$/mu
    for (let ms = 0; ms < 20_000 && (ctx(s).db.inTransaction || outsideRows(s) < 61); ms += 50) {
      await vi.advanceTimersByTimeAsync(50)
      // Whatever Aleph writes meanwhile, the file keeps the later row.
      expect(home()).toMatch(later)
    }
    expect(outsideRows(s)).toBe(61)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(home()).toMatch(later)
    expect(outsideIn(home())).toBe(61)
    // Aleph's write-back followed the second version: every row has its time of making.
    expect([...home().matchAll(/^\*+ outside row \d+\n:PROPERTIES:\n:ID: \S+\n:CREATED: /gmu)]).toHaveLength(61)
    expect(serializeWorkspace(ctx(s).db)).toBe(readFolderText(folder()))
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })
})

// The save after a reload in slices, and the log's timer, behind the
// document (EA15b part 4b, step 4, E58, docs/plans/ea15-the-budgets.md).
//
// A reload of many headings names each of them to the document, whose
// translator reads them in ticks once the write ends. A save's landing ends
// with the document's log (`saved()`), which reads whatever the ticks have
// not, in its own task: 0.6 to 0.75 s for 6,400 records at 100,000 blocks
// when the reload's landing saved at once, and 2.2 s when the timer that
// writes the log alone came due. Both now wait for the translator
// (`whenCaughtUp`), as the debounced save does since part 3.
//
// On `long-reload.test.ts`'s harness, with no `ALEPH_VERIFY_RELOAD`: with it
// the landing saves at once, holding the process, as before.
//
// A case fails on the app's own check of the saves (`divergence()`, `org-write-divergence.log`): the files the saves
// wrote against a full render of the folder, one serializer on both sides, so a change to what it writes, made alike
// on both, passes the check (test audit MD11). What the serializer writes is held by the cases that write an expected
// text: org's round trips (leaner-files, properties-outline, drawer-times) and org-sync's serialize-canonical,
// bare-link-lines, row-ids-and-times and emacs-roundtrip.

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { present, type WorkspaceReload } from '@aleph/shared'
import { WorkspaceDocument } from './document/document.js'
import { serializeWorkspace } from './org-sync/sync.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { setAssetWidth } from './services/asset-widths.js'
import { updateBlock } from './services/block-edits.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

const env = vi.hoisted(() => {
  const names = ['ALEPH_LONG_ROWS', 'ALEPH_SLICE_MS', 'ALEPH_SLICE_PAUSE_MS', 'ALEPH_VERIFY_RELOAD'] as const
  const was = Object.fromEntries(names.map(name => [name, process.env[name]]))
  process.env['ALEPH_LONG_ROWS'] = '20'
  process.env['ALEPH_SLICE_MS'] = '0'
  process.env['ALEPH_SLICE_PAUSE_MS'] = '5'
  delete process.env['ALEPH_VERIFY_RELOAD']
  return { names, was }
})

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'fd000000-0000-4000-a000-000000000001'
const ZED = 'fd000000-0000-4000-a000-000000000002'
const PAGE = 'fd000000-0000-4000-a000-000000000003'
const SEE = 'fd000000-0000-4000-a000-000000000004'
const stamp = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n`
/** Home with a note and Zed, and a Library page of October whose row links Zed: two files. */
const ORG =
  `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A note worth keeping\n${drawer(NOTE)}*** Zed\n${drawer(ZED)}` +
  `** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A page that names Zed\n${drawer(PAGE)}**** See [[id:${ZED}][Zed]]\n${drawer(SEE)}`

let root: string
let session: WorkspaceSession | null = null
let heard: WorkspaceReload[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-long-reload-save-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  heard = []
  // The document's ticks on the real event loop, each timed by the real
  // clock, and the session's timers the test's, as `long-write.test.ts`
  // takes them: a save can come due between two ticks.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})

afterEach(() => {
  session?.close()
  session = null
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
const turn = () => new Promise<void>(resolve => setImmediate(resolve))
const ctx = (s: WorkspaceSession) => present(s.getCtx())
const divergence = () => existsSync(join(workspaceIndexDir(app(), folder()), 'org-write-divergence.log'))

/** The session, and its document from its call to open, its seed and its base written. */
async function start(): Promise<{ s: WorkspaceSession; doc: WorkspaceDocument }> {
  const opened = vi.spyOn(WorkspaceDocument.prototype, 'open')
  const s = createWorkspaceSession(app(), 'build-1', undefined, r => heard.push(r))
  s.open({ path: homePath(), dir: folder(), status: 'ready' })
  session = s
  const doc = opened.mock.contexts.at(-1) as WorkspaceDocument
  for (let i = 0; i < 20_000 && (doc.store.meta('seeded') !== '1' || doc.folder.latestBase() === null); i++) await turn()
  expect(doc.folder.latestBase()).not.toBeNull()
  return { s, doc }
}

/** The launch's quiet stretch, then a save of Home's file, which the writer then holds; and the document has read it all. */
async function settle(s: WorkspaceSession, doc: WorkspaceDocument): Promise<void> {
  await vi.advanceTimersByTimeAsync(70_000)
  updateBlock(ctx(s), NOTE, 'A note, typed', null)
  await vi.advanceTimersByTimeAsync(1_500)
  for (let i = 0; i < 20_000 && doc.backlog() > 0; i++) await turn()
  expect(doc.backlog()).toBe(0)
}

/** `n` bare rows as an editor outside Aleph writes them under Home: no drawer, so the reload gives each its id. */
function rows(n: number): string {
  const stars = present(present(/^(\*+) A note, typed$/mu.exec(home()))[1])
  let text = ''
  for (let i = 1; i <= n; i++) text += `${stars} outside row ${i}\n`
  return text
}

const withIds = () => [...home().matchAll(/^\*+ outside row \d+\n:PROPERTIES:\n:ID: /gmu)].length

describe('behind the records of a reload in slices', () => {
  it('the save after a reload in slices follows the document', { timeout: 60_000 }, async () => {
    const { s, doc } = await start()
    await settle(s, doc)
    const { db } = ctx(s)
    // What the document had left to read at each landing's log step, and who waited for its translator.
    const waits = vi.spyOn(WorkspaceDocument.prototype, 'whenCaughtUp')
    const leftAtSaved: number[] = []
    const saved = WorkspaceDocument.prototype.saved
    vi.spyOn(WorkspaceDocument.prototype, 'saved').mockImplementation(function (this: WorkspaceDocument) {
      leftAtSaved.push(this.backlog())
      saved.call(this)
    })
    const log = vi.spyOn(console, 'log')
    // 60 bare rows come: the reload gives each its id in slices, and the save after it writes the ids back.
    writeFileSync(homePath(), home() + rows(60))
    expect(withIds()).toBe(0)
    // The loop turns and the clock moves 5 ms, a millisecond at a time.
    let landed = false
    for (let ms = 0; ms < 100_000 && withIds() < 60; ms++) {
      if (ms % 5 === 0) await turn()
      vi.advanceTimersByTime(1)
      if (!landed && heard.length === 1) {
        // The reload landed in that millisecond, with its commit, and armed
        // its save for now. The save follows the reload's end (part 4b,
        // step 7): the write's checkpoint, a task after its commit, 5 ms
        // here, then the line let go, right behind the write's answer. It
        // comes due before the loop turns again, with the reload's records
        // unread. Sixty are one tick's work for the translator here; the
        // thousands of a large reload are many ticks' work, and its save
        // comes due between two of them.
        landed = true
        vi.advanceTimersByTime(5)
        for (let i = 0; i < 20; i++) await Promise.resolve()
        vi.advanceTimersByTime(1)
      }
    }
    expect(landed).toBe(true)
    expect(withIds()).toBe(60)
    // The line is held until the write's checkpoint, a task after its commit.
    for (let ms = 0; ms < 1_000 && present(ctx(s).line).busy; ms++) {
      if (ms % 5 === 0) await turn()
      vi.advanceTimersByTime(1)
    }
    expect(present(ctx(s).line).busy).toBe(false)
    expect(heard).toHaveLength(1)
    expect(log.mock.calls.filter(call => /^\[org\] a large write \(outside, 60\) ran in \d+ slices over/u.test(String(call[0])))).toHaveLength(1)
    // The save's log step found the reload's records read: the ticks read them, and the save waited for them.
    expect(leftAtSaved.length).toBeGreaterThanOrEqual(1)
    for (const left of leftAtSaved) expect(left).toBeLessThanOrEqual(20)
    expect(waits.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(serializeWorkspace(db)).toBe(readFolderText(folder()))
    // And the idle check finds every file as the index would write it.
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it('a quit in the middle of the slices lands the reload and its save: the folder and the index agree at the next open', { timeout: 60_000 }, async () => {
    const { s, doc } = await start()
    await settle(s, doc)
    writeFileSync(homePath(), home() + rows(60))
    for (let ms = 0; ms < 100_000 && !ctx(s).db.inTransaction; ms++) {
      if (ms % 5 === 0) await turn()
      vi.advanceTimersByTime(1)
    }
    for (let ms = 0; ms < 100; ms++) vi.advanceTimersByTime(1)
    expect(ctx(s).db.inTransaction).toBe(true)
    expect(heard).toHaveLength(0)
    await s.quit(0)
    session = null
    // Landed with the quit, and saved by it: each row once in the file, with the id the reload gave it.
    expect(heard).toHaveLength(1)
    expect(withIds()).toBe(60)
    expect(divergence()).toBe(false)
    const log = vi.spyOn(console, 'log')
    const again = (await start()).s
    // The index was kept as the quit left it, and renders what the folder holds.
    expect(log.mock.calls.filter(call => /rebuil|built again/iu.test(String(call[0])))).toHaveLength(0)
    expect(ctx(again).db.prepare("SELECT COUNT(*) FROM blocks WHERE content LIKE 'outside row %'").pluck().get()).toBe(60)
    expect(serializeWorkspace(ctx(again).db)).toBe(readFolderText(folder()))
  })

  it("the log's timer follows the document too", { timeout: 60_000 }, async () => {
    const { s, doc } = await start()
    await settle(s, doc)
    const waits = vi.spyOn(WorkspaceDocument.prototype, 'whenCaughtUp')
    const saved = vi.spyOn(WorkspaceDocument.prototype, 'saved')
    // As after a write of thousands: the first ask finds the translator far behind.
    const backlog = vi.spyOn(WorkspaceDocument.prototype, 'backlog').mockReturnValueOnce(100)
    // A write the document keeps beside the files: no save follows it, and the log's timer does.
    setAssetWidth(ctx(s), NOTE, 'a.png', 320)
    ctx(s).requestOrgSync()
    expect(doc.pending()).toBe(true)
    await vi.advanceTimersByTimeAsync(1_000)
    for (let i = 0; i < 200 && saved.mock.calls.length === 0; i++) await turn()
    // The timer asked how far behind it was, waited for the translator, and wrote the log once it had read the write.
    expect(backlog).toHaveBeenCalled()
    expect(waits).toHaveBeenCalledTimes(1)
    expect(saved).toHaveBeenCalledTimes(1)
    expect(present(saved.mock.invocationCallOrder[0])).toBeGreaterThan(present(waits.mock.invocationCallOrder[0]))
    expect(doc.pending()).toBe(false)
  })
})

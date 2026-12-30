// The rebuild behind the window (EA11, docs/plans/ea11-a-reload-that-takes-what-changed.md,
// §2): an index another version of the load built opens as it is, serves
// the session, and is replaced by one built from the files, with what the
// session wrote meanwhile; a quit before the swap leaves it, for the next
// open to try again.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import { hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from './db/index.js'
import { readOrgFileRecords, readOrgFileState } from './org-file-state.js'
import { loadFiles } from './org-sync/load-files.js'
import { LOAD_STAMP } from './org-sync/load-version.js'
import { loadWorkspace } from './org-sync/load.js'
import { WorkspaceDocument } from './document/document.js'
import { documentState } from './document/test-support.js'
import { waitUntil, watchArmed } from '../../test-support/session-waits.js'
import { graphDiff, graphOf, readFolderText, writeFolderText } from './org-sync/test-support.js'
import { rebuildHere, type RebuildBehind, type RebuildJob } from './rebuild-behind.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import type { Ctx } from './services/context.js'
import { asWindow } from './ipc/graph-changed.js'
import { positionAfterLast } from './services/positions.js'
import { trashBlock } from './services/trash.js'
import { workspaceIndexDir } from './workspace-index.js'
import { readTrashFile } from './workspace-trash.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const HOME = '00000000-0000-0000-0000-000000000008'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer('aa000000-0000-4000-a000-000000000002')}`

let root: string
/** The workspace folder, and its home.org, where these rows live. */
let folder: string
let home: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-rebuild-behind-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  home = join(folder, 'home.org')
})

afterEach(() => {
  session?.close()
  session = null
  rmSync(root, { recursive: true, force: true })
})

const status = () => ({ path: home, dir: folder, status: 'ready' as const })
const indexDir = () => workspaceIndexDir(join(root, 'app'), folder)
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** A workspace whose index another version of the load built. */
function builtByAnotherLoad(): void {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open(status())
  s.close()
  const db = new Sqlite(join(indexDir(), 'index.db'))
  db.prepare("UPDATE org_file_state SET build = 'load:0'").run()
  db.close()
}

/** A build behind the window that waits for `go` before it runs. */
function heldBuild(): { start: (job: RebuildJob) => RebuildBehind; go: () => void; started: () => boolean } {
  let release: () => void = () => {}
  let began = false
  const gate = new Promise<void>(r => (release = r))
  return {
    start: job => {
      began = true
      const inner = { stop: () => {} }
      const done = gate.then(() => {
        const run = rebuildHere(job)
        inner.stop = run.stop
        return run.done
      })
      return { done, stop: () => { inner.stop() } }
    },
    go: () => { release() },
    started: () => began,
  }
}

describe('the rebuild behind the window', () => {
  it('serves the kept index, then swaps in one built from the files with what was written meanwhile', async () => {
    builtByAnotherLoad()
    const build = heldBuild()
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
    session = s
    s.open(status())
    expect(build.started()).toBe(true)
    const ctx = () => present(s.getCtx())
    // The kept index serves: no rebuild at the open, its record still the old load's.
    expect(readOrgFileState(ctx().db)?.loadVersion).toBe('load:0')
    // Written while the fresh index builds: one saved, one still pending at the swap.
    updateBlock(ctx(), NOTE, 'Typed while it built', null)
    await waitUntil(() => readFolderText(folder).includes('Typed while it built'))
    expect(readOrgFileState(ctx().db)?.loadVersion).toBe('load:0')
    const row = createBlock(ctx(), 'A row made just before the swap', null, HOME, positionAfterLast(ctx().db, HOME)).block.id
    build.go()
    for (let i = 0; i < 200 && readOrgFileState(ctx().db)?.loadVersion !== LOAD_STAMP; i++) await sleep(10)
    expect(readOrgFileState(ctx().db)?.loadVersion).toBe(LOAD_STAMP)
    const content = (id: string) => ctx().db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
    expect(content(NOTE)).toBe('Typed while it built')
    expect(content(row)).toBe('A row made just before the swap')
    const file = readFolderText(folder)
    expect(file).toContain('Typed while it built')
    expect(file).toContain('A row made just before the swap')
    // The swapped index holds what a load of the files builds.
    const fresh = openDatabase(join(root, 'fresh'))
    try {
      const trash = readTrashFile(join(root, 'workspace'))
      loadFiles(fresh, file, { zone: hostTimeZone(), trash: trash.kind === 'text' ? trash.text : '' })
      expect(graphDiff(graphOf(ctx().db), graphOf(fresh))).toBe('')
    } finally {
      fresh.close()
    }
  })

  it('carries an edit made outside Aleph while it built, which the kept index took by heading', async () => {
    builtByAnotherLoad()
    const build = heldBuild()
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
    session = s
    s.open(status())
    await watchArmed(folder)
    writeFileSync(home, readFileSync(home, 'utf8').replace('Another note', 'Edited in Emacs while it built'))
    const content = (id: string) => present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
    for (let i = 0; i < 200 && content('aa000000-0000-4000-a000-000000000002') !== 'Edited in Emacs while it built'; i++) await sleep(25)
    expect(content('aa000000-0000-4000-a000-000000000002')).toBe('Edited in Emacs while it built')
    build.go()
    for (let i = 0; i < 200 && readOrgFileState(present(s.getCtx()).db)?.loadVersion !== LOAD_STAMP; i++) await sleep(10)
    expect(readOrgFileState(present(s.getCtx()).db)?.loadVersion).toBe(LOAD_STAMP)
    expect(content('aa000000-0000-4000-a000-000000000002')).toBe('Edited in Emacs while it built')
  })

  // A rename's last save stops the build. When that save fails the session stays open, and the old load's index served
  // until the next launch (#2113).
  it('starts again after a last save that leaves the session open, and swaps in', async () => {
    builtByAnotherLoad()
    const jobs: Array<{ stopped: boolean }> = []
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, (job) => {
      const mine = { stopped: false }
      jobs.push(mine)
      // The first never ends by itself: the last save stops it.
      if (jobs.length === 1) return { done: new Promise(() => {}), stop: () => (mine.stopped = true) }
      return rebuildHere(job)
    })
    session = s
    s.open(status())
    updateBlock(present(s.getCtx()), NOTE, 'Typed just before the last save', null)
    s.flush()
    expect(jobs.map((j) => j.stopped)).toEqual([true, false])
    await waitUntil(() => readOrgFileState(present(s.getCtx()).db)?.loadVersion === LOAD_STAMP)
    expect(present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTE)).toBe('Typed just before the last save')
  })

  it('leaves the kept index, still the old load\'s, when the session ends before the swap', async () => {
    builtByAnotherLoad()
    const build = heldBuild()
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
    s.open(status())
    updateBlock(present(s.getCtx()), NOTE, 'Typed before the quit', null)
    s.close()
    build.go()
    await sleep(50)
    const db = new Sqlite(join(indexDir(), 'index.db'), { readonly: true })
    try {
      expect(readOrgFileState(db)?.loadVersion).toBe('load:0')
    } finally {
      db.close()
    }
    expect(readFolderText(folder)).toContain('Typed before the quit')
  })

  it('leaves alone the files whose text the swap didn\'t change, and records each (#100)', async () => {
    builtByAnotherLoad()
    // Every file a day old: a write since sets its time to now.
    const day = new Date(Date.now() - 86_400_000)
    const files = orgFiles(folder)
    for (const path of files) utimesSync(join(folder, path), day, day)
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, rebuildHere)
    session = s
    s.open(status())
    for (let i = 0; i < 200 && readOrgFileState(present(s.getCtx()).db)?.loadVersion !== LOAD_STAMP; i++) await sleep(10)
    expect(readOrgFileState(present(s.getCtx()).db)?.loadVersion).toBe(LOAD_STAMP)
    // The save after the swap landed with the stamp, in one tick, and the close lands any other the session owes.
    s.close()
    session = null
    expect(files.filter(path => statSync(join(folder, path)).mtimeMs > day.getTime() + 1000)).toEqual([])
    const db = new Sqlite(join(indexDir(), 'index.db'), { readonly: true })
    try {
      expect([...readOrgFileRecords(db).keys()].sort()).toEqual([...files].sort())
    } finally {
      db.close()
    }
  })
})

describe('a row taken from another computer just before the swap (#2031, #2050)', () => {
  it('comes back into the index and the files, and keeps its record, while the open index holds an edit the files lack', async () => {
    builtByAnotherLoad()
    const build = heldBuild()
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
    session = s
    s.open(status())
    const ctx = () => present(s.getCtx())
    await watchArmed(folder)
    // The other computer: its own index over the same folder, which leaves the files to the first.
    const dir = join(root, 'other')
    const db = openDatabase(dir)
    loadWorkspace(db, readFolderText(folder), { zone: hostTimeZone() })
    const other = new WorkspaceDocument(db, { dir, folder, zone: hostTimeZone(), later: () => {}, writes: () => false })
    const otherWrote = () => {
      other.changed()
      other.settle()
      other.saved()
    }
    try {
      // It joins the first's document, once that is seeded.
      await waitUntil(() => other.folder.latestBase() !== null)
      other.open()
      other.settle()
      other.store.takeOutbox()
      const beforeHalf = readFileSync(home, 'utf8')
      // Another app is half way through a line: no save lands over it, so the index stays ahead of the files.
      writeFileSync(home, `${readFileSync(home, 'utf8')}*** Half a li`)
      const row = createBlock({ db, requestOrgSync: () => {} }, 'Buy oat milk', null, HOME, positionAfterLast(db, HOME)).block.id
      otherWrote()
      const content = () => ctx().db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row)
      await waitUntil(() => content() === 'Buy oat milk')
      expect(readOrgFileState(ctx().db)?.dirty).toBe(true)
      build.go()
      // The swapped index has no record of the files yet: the half line still holds the save back.
      await waitUntil(() => readOrgFileState(ctx().db)?.loadVersion !== 'load:0')
      // The row the files missed is in the swapped index, under Home (#2050).
      expect(ctx().db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(row, HOME), 'the row under Home').toBeDefined()
      // The other app finishes: its half line goes, and the next save writes the row.
      writeFileSync(home, beforeHalf)
      updateBlock(ctx(), NOTE, 'Saved once the line went', null)
      await waitUntil(() => readFileSync(home, 'utf8').includes('Buy oat milk'), 10_000)
      s.close()
      session = null
      other.take()
      otherWrote()
      expect(documentState(other.store).blocks[row], "the row's record").toBeDefined()
      expect(db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(row)).toBe('Buy oat milk')
      expect(db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(row, HOME), "the other computer's row under Home").toBeDefined()
    } finally {
      other.close()
      db.close()
    }
  }, 60_000)
})

const content = (s: WorkspaceSession, id: string) => present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
const under = (s: WorkspaceSession, id: string, parent: string) =>
  present(s.getCtx()).db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent) === 1
const trashed = (s: WorkspaceSession, id: string) => present(s.getCtx()).db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck().get(id) === 1

/** A session that writes the files, over an index another load built, its rebuild held until `go`. */
function serving(): { s: WorkspaceSession; go: () => void } {
  builtByAnotherLoad()
  const build = heldBuild()
  const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
  session = s
  s.open(status())
  expect(s.writesFiles()).toBe(true)
  return { s, go: build.go }
}

/** The rebuild let go, and its swap waited for. */
async function swapped(s: WorkspaceSession, go: () => void): Promise<void> {
  const kept = present(s.getCtx()).db
  go()
  await waitUntil(() => present(s.getCtx()).db !== kept)
}

/** The session closed, and the workspace opened again. */
function reopened(s: WorkspaceSession): WorkspaceSession {
  s.close()
  const next = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, heldBuild().start)
  session = next
  next.open(status())
  return next
}

describe('a new file another app is creating, which the save after the swap also writes (#2083)', () => {
  /** A month the workspace has no file for, so the index has no record of one. */
  const MONTH = join('calendar', '2027-03.org')
  const HALF = '#+title: 2027-03 March\n* 2027-03-09 Tuesday\n** Water the fer'
  const WHOLE = `${HALF}ns\n`
  const month = () => join(folder, MONTH)
  const text = () => (existsSync(month()) ? readFileSync(month(), 'utf8') : '')
  const titled = (s: WorkspaceSession, title: string) =>
    present(s.getCtx()).db.prepare('SELECT count(*) FROM blocks WHERE content = ? AND id NOT IN (SELECT block_id FROM trash)').pluck().get(title)
  const half = (contents = HALF) => {
    mkdirSync(join(folder, 'calendar'), { recursive: true })
    writeFileSync(month(), contents)
  }
  /** The first row of that month: its save makes the file. */
  const firstRow = (ctx: Ctx, title = 'First row of the month') => {
    const { dayId } = getOrCreateDate(ctx, 2027, 3, 5)
    return createBlock(ctx, title, null, dayId, positionAfterLast(ctx.db, dayId)).block.id
  }
  const bothWritten = () => text().includes('First row of the month') && text().includes('Water the fern')

  it('is not written over, and takes the edit once the other app finishes', async () => {
    const { s, go } = serving()
    await watchArmed(folder)
    half()
    const row = firstRow(present(s.getCtx()))
    await swapped(s, go)
    expect(text(), 'the half-written file, as the other app left it').toBe(HALF)
    expect(content(s, row), 'on screen after the swap').toBe('First row of the month')
    writeFileSync(month(), WHOLE)
    await waitUntil(bothWritten, 10_000)
    expect(text()).toContain('** Water the ferns\n')
    expect(text().match(/^\* 2027-03-/gmu), 'the two days, once each').toHaveLength(2)
    expect(titled(s, 'Water the ferns'), "the other app's row, on screen").toBe(1)
    expect(content(s, row), 'the edit, still on screen').toBe('First row of the month')
    const next = reopened(s)
    expect(content(next, row), 'the edit, after a reopen').toBe('First row of the month')
    expect(titled(next, 'Water the ferns'), "the other app's row, after a reopen").toBe(1)
    expect(bothWritten(), 'both in the file, after a reopen').toBe(true)
  }, 60_000)

  it('takes the edit too when the other app never ends its last line', async () => {
    const { s, go } = serving()
    await watchArmed(folder)
    half()
    const row = firstRow(present(s.getCtx()))
    await swapped(s, go)
    expect(text()).toBe(HALF)
    // The poll finds the file, and the watch takes it as it is once it has stood still.
    await waitUntil(() => text().includes('First row of the month'), 20_000)
    expect(text()).toContain('Water the fer')
    expect(content(s, row)).toBe('First row of the month')
    expect(titled(s, 'Water the fer')).toBe(1)
    await waitUntil(() => readOrgFileState(present(s.getCtx()).db)?.dirty === false, 10_000)
  }, 60_000)

  it('is not written over by what the new load alone writes there, with nothing of yours unsaved', async () => {
    builtByAnotherLoad()
    const start = (job: RebuildJob): RebuildBehind => {
      const run = rebuildHere(job)
      return {
        done: run.done.then(result => {
          const built = openDatabase(job.dir, job.name)
          firstRow({ db: built, requestOrgSync: () => {} })
          built.close()
          half()
          return result
        }),
        stop: run.stop,
      }
    }
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, start)
    session = s
    s.open(status())
    const kept = present(s.getCtx()).db
    await waitUntil(() => present(s.getCtx()).db !== kept)
    expect(text(), 'the half-written file, as the other app left it').toBe(HALF)
    writeFileSync(month(), WHOLE)
    await waitUntil(bothWritten, 10_000)
    expect(titled(s, 'Water the ferns')).toBe(1)
    expect(titled(s, 'First row of the month')).toBe(1)
  }, 60_000)

  it.each([
    ['holds text under no heading', 'A line under no heading\n', 'A line under no heading'],
    ['holds rows under a heading that names no date', '* Not a day\n** Water the ferns\n', '** Water the ferns'],
    ['gives a row the id of one that stands in another file', `* 2027-03-09 Tuesday\n** A copy of the note\n${drawer(NOTE)}`, '** A copy of the note'],
  ])('takes the edit when the finished file %s', async (_what, contents, kept) => {
    const { s, go } = serving()
    await watchArmed(folder)
    half()
    const row = firstRow(present(s.getCtx()))
    await swapped(s, go)
    expect(text()).toBe(HALF)
    writeFileSync(month(), contents)
    await waitUntil(() => text().includes('First row of the month'), 10_000)
    expect(text()).toContain(kept)
    expect(content(s, row)).toBe('First row of the month')
    expect(content(s, NOTE), 'the note, in its own file').toBe('A note worth keeping')
    expect(under(s, NOTE, HOME)).toBe(true)
    expect(readFileSync(home, 'utf8')).toContain('A note worth keeping')
  }, 60_000)

  it('an ordinary swap, with everything saved and nothing changed outside, reloads nothing and writes nothing', async () => {
    const log = vi.spyOn(console, 'log')
    try {
      const { s, go } = serving()
      await swapped(s, go)
      await waitUntil(() => readOrgFileState(present(s.getCtx()).db)?.dirty === false)
      const lines = log.mock.calls.map(c => String(c[0]))
      expect(lines.filter(l => l.startsWith('[org] reloaded'))).toEqual([])
      expect(lines.filter(l => /^\[org\] (?:saved|nothing to write)/u.test(l))).toEqual([expect.stringContaining('nothing to write')])
    } finally {
      log.mockRestore()
    }
  }, 60_000)

  it('is left alone by a computer that does not write the files, and the writer puts both in it', async () => {
    builtByAnotherLoad()
    const writer = createWorkspaceSession(join(root, 'other-app'), 'build-2')
    writer.open(status())
    try {
      asWindow(1, () => updateBlock(present(writer.getCtx()), NOTE, 'Typed on the writer', null))
      await waitUntil(() => writer.writesFiles() && readFolderText(folder).includes('Typed on the writer'))
      const build = heldBuild()
      const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
      session = s
      s.open(status())
      expect(s.writesFiles()).toBe(false)
      half()
      const row = firstRow(present(s.getCtx()))
      await swapped(s, build.go)
      expect(text(), 'the half-written file, as the other app left it').toBe(HALF)
      expect(content(s, row), 'on screen after the swap').toBe('First row of the month')
      writeFileSync(month(), WHOLE)
      await waitUntil(bothWritten, 20_000)
      expect(s.writesFiles()).toBe(false)
      await waitUntil(() => titled(s, 'Water the ferns') === 1, 10_000)
      expect(content(s, row)).toBe('First row of the month')
    } finally {
      writer.close()
    }
  }, 60_000)
})

describe('an edit made just before the swap, while another app is half way through a file (#2076)', () => {
  it('stays on screen, reaches the files once the other app finishes, and is there after a reopen', async () => {
    const { s, go } = serving()
    await watchArmed(folder)
    // Another app is half way through a line: no save lands over it.
    const whole = readFileSync(home, 'utf8')
    writeFileSync(home, `${whole}*** Half a li`)
    updateBlock(present(s.getCtx()), NOTE, 'Edited just before the swap', null)
    await swapped(s, go)
    expect(content(s, NOTE), 'on screen after the swap').toBe('Edited just before the swap')
    expect(readFileSync(home, 'utf8'), 'the half line, as the other app left it').toBe(`${whole}*** Half a li`)
    // The other app finishes its line: the save lands beside it.
    writeFileSync(home, `${whole}*** Half a line, finished\n`)
    await waitUntil(() => readFileSync(home, 'utf8').includes('Edited just before the swap'), 10_000)
    expect(readFileSync(home, 'utf8')).toContain('Half a line, finished')
    expect(content(reopened(s), NOTE), 'after a reopen').toBe('Edited just before the swap')
  }, 60_000)

  it('carries a row made and a row trashed in that moment too', async () => {
    const { s, go } = serving()
    const ctx = () => present(s.getCtx())
    await watchArmed(folder)
    // A row a first save writes, to trash later.
    const old = createBlock(ctx(), 'A row to trash', null, NOTE, positionAfterLast(ctx().db, NOTE)).block.id
    await waitUntil(() => readFileSync(home, 'utf8').includes('A row to trash'), 10_000)
    const whole = readFileSync(home, 'utf8')
    writeFileSync(home, `${whole}*** Half a li`)
    updateBlock(ctx(), NOTE, 'Edited just before the swap', null)
    const row = createBlock(ctx(), 'A row made just before the swap', null, NOTE, positionAfterLast(ctx().db, NOTE)).block.id
    trashBlock(ctx(), old)
    await swapped(s, go)
    expect(content(s, NOTE), 'the edit, on screen after the swap').toBe('Edited just before the swap')
    expect(under(s, row, NOTE), 'the row made, on screen after the swap').toBe(true)
    expect(trashed(s, old), 'the row trashed, in the Trash after the swap').toBe(true)
    writeFileSync(home, `${whole}*** Half a line, finished\n`)
    await waitUntil(() => readFileSync(home, 'utf8').includes('A row made just before the swap'), 10_000)
    const file = readFileSync(home, 'utf8')
    expect(file).toContain('Edited just before the swap')
    expect(file).toContain('Half a line, finished')
    expect(file).not.toContain('A row to trash')
    const next = reopened(s)
    expect(content(next, NOTE), 'the edit, after a reopen').toBe('Edited just before the swap')
    expect(under(next, row, NOTE), 'the row made, after a reopen').toBe(true)
    expect(trashed(next, old), 'the row trashed, after a reopen').toBe(true)
  }, 60_000)
})

describe('the swap on a computer that doesn\'t write the files (#2063)', () => {
  it('records the load that built the index, so the next open keeps it with no build owed', async () => {
    builtByAnotherLoad()
    // Another computer, over the same folder, takes the files by being used.
    const writer = createWorkspaceSession(join(root, 'other-app'), 'build-2')
    writer.open(status())
    try {
      asWindow(1, () => updateBlock(present(writer.getCtx()), NOTE, 'Typed on the writer', null))
      await waitUntil(() => writer.writesFiles() && readFolderText(folder).includes('Typed on the writer'))
      const build = heldBuild()
      const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, build.start)
      session = s
      s.open(status())
      expect(s.writesFiles()).toBe(false)
      const kept = present(s.getCtx()).db
      build.go()
      await waitUntil(() => present(s.getCtx()).db !== kept)
      // A save after the swap, held back for the writer.
      updateBlock(present(s.getCtx()), 'aa000000-0000-4000-a000-000000000002', 'Written here, saved by the writer', null)
      await sleep(1300)
      s.close()
      session = null

      const again = heldBuild()
      const next = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, again.start)
      session = next
      const log = vi.spyOn(console, 'log')
      try {
        next.open(status())
        expect(log.mock.calls.map(c => String(c[0])).filter(l => / index \w+ in \d+ ms$/u.test(l))).toEqual([expect.stringContaining(' index kept in ')])
      } finally {
        log.mockRestore()
      }
      expect(next.writesFiles()).toBe(false)
      expect(again.started()).toBe(false)
      expect(readOrgFileState(present(next.getCtx()).db)?.loadVersion).toBe(LOAD_STAMP)
    } finally {
      writer.close()
    }
  }, 60_000)
})

describe('a file edited outside Aleph during the swap (#89)', () => {
  it('is read in before the save after the swap, which writes the new load\'s change beside it', async () => {
    builtByAnotherLoad()
    const other = 'aa000000-0000-4000-a000-000000000002'
    // The new load changes a row the files hold as the old one wrote it, and
    // the file is edited outside Aleph as the swap begins.
    const start = (job: RebuildJob): RebuildBehind => {
      const run = rebuildHere(job)
      return {
        done: run.done.then(result => {
          const built = openDatabase(job.dir, job.name)
          built.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Another note, as the new load reads it', other)
          built.close()
          writeFileSync(home, readFileSync(home, 'utf8').replace('A note worth keeping', 'Edited outside during the swap'))
          return result
        }),
        stop: run.stop,
      }
    }
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, start)
    session = s
    s.open(status())
    const ctx = () => present(s.getCtx())
    for (let i = 0; i < 200 && readOrgFileState(ctx().db)?.loadVersion !== LOAD_STAMP; i++) await sleep(10)
    expect(readOrgFileState(ctx().db)?.loadVersion).toBe(LOAD_STAMP)
    const content = (id: string) => ctx().db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
    for (let i = 0; i < 300 && content(NOTE) !== 'Edited outside during the swap'; i++) await sleep(10)
    expect(content(NOTE)).toBe('Edited outside during the swap')
    expect(content(other)).toBe('Another note, as the new load reads it')
    await sleep(1300)
    const file = readFileSync(home, 'utf8')
    expect(file).toContain('Edited outside during the swap')
    expect(file).toContain('Another note, as the new load reads it')
  })
})

// Windows lets a read-only folder be written into, and root writes anywhere.
describe.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('a write that fails at the save after the swap (#2069)', () => {
  const OTHER = 'aa000000-0000-4000-a000-000000000002'
  const NEW_LOAD = 'Another note, as the new load reads it'
  afterEach(() => {
    chmodSync(folder, 0o755)
  })

  /**
   * A writer's session swapped onto an index whose new load changes a row the
   * files hold as the old one wrote it, the folder read-only as the save
   * after the swap tries to write it.
   */
  async function swappedReadOnly(): Promise<WorkspaceSession> {
    builtByAnotherLoad()
    const start = (job: RebuildJob): RebuildBehind => {
      const run = rebuildHere(job)
      return {
        done: run.done.then(result => {
          const built = openDatabase(job.dir, job.name)
          built.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(NEW_LOAD, OTHER)
          built.close()
          chmodSync(folder, 0o500)
          return result
        }),
        stop: run.stop,
      }
    }
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, start)
    session = s
    s.open(status())
    const kept = present(s.getCtx()).db
    await waitUntil(() => present(s.getCtx()).db !== kept)
    return s
  }

  it('leaves a record of the load, so the next open keeps the index with the edit the files lack', async () => {
    const s = await swappedReadOnly()
    updateBlock(present(s.getCtx()), NOTE, 'Typed while the folder was read-only', null)
    s.close()
    session = null
    expect(readFileSync(home, 'utf8')).not.toContain('Typed while the folder was read-only')
    chmodSync(folder, 0o755)

    const again = heldBuild()
    const next = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, again.start)
    session = next
    const log = vi.spyOn(console, 'log')
    try {
      next.open(status())
      expect(log.mock.calls.map(c => String(c[0])).filter(l => / index \w+ in \d+ ms$/u.test(l))).toEqual([expect.stringContaining(' index recovered in ')])
    } finally {
      log.mockRestore()
    }
    expect(again.started()).toBe(false)
    const content = (id: string) => present(next.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
    expect(content(NOTE)).toBe('Typed while the folder was read-only')
    expect(readFileSync(home, 'utf8')).toContain('Typed while the folder was read-only')
    expect(readFileSync(home, 'utf8')).toContain(NEW_LOAD)
  }, 60_000)

  it('finishes the swap, so the folder is still watched', async () => {
    const s = await swappedReadOnly()
    chmodSync(folder, 0o755)
    await watchArmed(folder)
    writeFileSync(home, readFileSync(home, 'utf8').replace('A note worth keeping', 'Edited outside after the swap'))
    const content = (id: string) => present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
    await waitUntil(() => content(NOTE) === 'Edited outside after the swap')
    expect(content(OTHER)).toBe(NEW_LOAD)
  }, 60_000)
})

/** The folder's org files, by their paths in it. */
function orgFiles(dir: string, under = ''): string[] {
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? (e.name.startsWith('.') ? [] : orgFiles(dir, join(under, e.name))) : e.name.endsWith('.org') ? [join(under, e.name)] : [],
  )
}

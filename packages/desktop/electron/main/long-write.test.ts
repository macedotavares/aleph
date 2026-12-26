// A large write of your own in a session (EA15b part 3,
// docs/plans/ea15-the-budgets.md, `services/write-line.ts`): it runs in
// slices inside one transaction, and the session parks what would write the
// index or read it whole until it ends. No file changes while it runs, and
// one save after it writes it whole; a quit in the middle finishes it first;
// a refused write leaves the files and the index as they were; and it waits
// for a save in flight to land. The save that follows it waits for the
// document: its translator reads the write's records in ticks, and the save
// lands once it has read them all, with every record in this device's log.
//
// A slice here is one step, with 5 ms between two (`ALEPH_SLICE_MS=0`,
// `ALEPH_SLICE_PAUSE_MS=5`): the clock is the test's, so a slice sized by
// time would never end.
//
// A case fails on the app's own check of the saves (`divergence()`, `org-write-divergence.log`): the files the saves
// wrote against a full render of the folder, one serializer on both sides, so a change to what it writes, made alike
// on both, passes the check (test audit MD11). What the serializer writes is held by the cases that write an expected
// text: org's round trips (leaner-files, properties-outline, drawer-times) and org-sync's serialize-canonical,
// bare-link-lines, row-ids-and-times and emacs-roundtrip.

import { listRowsApart } from '../../test-support/list-rows.js'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { generateNKeysBetween, isLongWriteCancelled, newBlockId, present, type LongWriteProgress, type OutlineEdit, type OutlineEditAnswer, type OutlineOp } from '@aleph/shared'
import { openDatabase } from './db/index.js'
import { WorkspaceDocument } from './document/document.js'
import { differences, documentState, indexState } from './document/test-support.js'
import { loadWorkspace } from './org-sync/load.js'
import { openWorkspaceIndex } from './open-workspace.js'
import { renderWorkspace } from './org-sync/sync.js'
import { graphDiff, graphOf, writeFolderText } from './org-sync/test-support.js'
import { readIndexZone, readOrgFileState } from './org-file-state.js'
import { removeTagFromBlocksSteps } from './services/tag-edits.js'
import { updateBlock } from './services/block-edits.js'
import { outlineEditSteps } from './services/outline-edit.js'
import { pasteRows, redoPasteRows, redoPasteRowsSteps, undoPasteRows, undoPasteRowsSteps } from './services/paste-rows.js'
import { isHeld } from './services/take-away.js'
import { inLine } from './services/write-line.js'
import type { WriteSteps, WriteWait } from './services/context.js'
import { readSettingsJson, readWorkspaceSettings, settingsFromIndex, settingsPath, writeWorkspaceSettings } from './workspace-settings.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

const env = vi.hoisted(() => {
  const was = { slice: process.env['ALEPH_SLICE_MS'], pause: process.env['ALEPH_SLICE_PAUSE_MS'] }
  process.env['ALEPH_SLICE_MS'] = '0'
  process.env['ALEPH_SLICE_PAUSE_MS'] = '5'
  return was
})

// One window, which hears each large write's progress (EA15d part 4: a cancel names the write by its id).
const heard = vi.hoisted(() => ({ progress: [] as LongWriteProgress[] }))
vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => [
      {
        webContents: {
          send: (channel: string, message: unknown) => {
            if (channel === 'aleph:long-write') heard.progress.push(message as LongWriteProgress)
          },
        },
      },
    ],
  },
}))

const HOME = '00000000-0000-0000-0000-000000000008'
const NOTE = 'fc000000-0000-4000-a000-000000000001'
const stamp = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer(NOTE)}`

let root: string
let session: WorkspaceSession | null = null
let pool: string | undefined

beforeEach(() => {
  heard.progress.length = 0
  root = mkdtempSync(join(tmpdir(), 'aleph-long-write-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  pool = process.env['ALEPH_SAVE_POOL_BYTES']
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  if (pool === undefined) delete process.env['ALEPH_SAVE_POOL_BYTES']
  else process.env['ALEPH_SAVE_POOL_BYTES'] = pool
  rmSync(root, { recursive: true, force: true })
})

afterAll(() => {
  if (env.slice === undefined) delete process.env['ALEPH_SLICE_MS']
  else process.env['ALEPH_SLICE_MS'] = env.slice
  if (env.pause === undefined) delete process.env['ALEPH_SLICE_PAUSE_MS']
  else process.env['ALEPH_SLICE_PAUSE_MS'] = env.pause
})

const folder = () => join(root, 'workspace')
const app = () => join(root, 'app')
const home = () => readFileSync(join(folder(), 'home.org'), 'utf8')

function start(): WorkspaceSession {
  const s = createWorkspaceSession(app(), 'build-1')
  s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
  session = s
  return s
}

const ctx = (s: WorkspaceSession) => present(s.getCtx())
const marked = (s: WorkspaceSession) => present(readOrgFileState(ctx(s).db)).dirty
const divergence = () => existsSync(join(workspaceIndexDir(app(), folder()), 'org-write-divergence.log'))

/** The launch's quiet stretch, then a save of Home's file, which the writer then holds. */
async function settle(s: WorkspaceSession): Promise<void> {
  await vi.advanceTimersByTimeAsync(70_000)
  updateBlock(ctx(s), NOTE, 'A note, typed', null)
  await vi.advanceTimersByTimeAsync(1_500)
}

/** Every org file of the folder with its text: what a save changes. */
function files(dir = folder(), under = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const path = under === '' ? entry.name : `${under}/${entry.name}`
    if (entry.isDirectory()) Object.assign(out, files(join(dir, entry.name), path))
    else if (entry.name.endsWith('.org')) out[path] = readFileSync(join(dir, entry.name), 'utf8')
  }
  return out
}

/** The rows of the tables a row's making writes, in a stable order. */
function rows(db: Database): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const table of ['blocks', 'placements', 'block_places', 'block_links', 'block_tags', 'trash']) {
    out[table] = (db.prepare(`SELECT * FROM "${table}"`).all() as object[]).map(r => JSON.stringify(r)).sort()
  }
  return out
}

/** An edit making `n` rows under Home at the key, as a paste sends it. */
function making(n: number): OutlineEdit {
  const at = Date.now()
  const ops: OutlineOp[] = generateNKeysBetween('a5', null, n).map((position, i) => ({
    kind: 'create',
    blockId: newBlockId(at + i),
    placementId: randomUUID(),
    parentId: HOME,
    position,
    content: `pasted row ${i + 1}`,
    at,
    task: null,
  }))
  return { ops }
}

/** The edit through the session's line, as the window's call sends a large one. */
const write = (s: WorkspaceSession, edit: OutlineEdit): Promise<OutlineEditAnswer> =>
  present(ctx(s).line).long(ctx(s).db, outlineEditSteps(ctx(s), edit), fn => fn())

/** `steps`, refused at its step `at`. */
function refusedAt<T>(steps: WriteSteps<T>, at: number): WriteSteps<T> {
  const inner = steps.steps
  function* failing(): Generator<number | WriteWait, T, void> {
    for (let done = 1; ; done++) {
      const r = inner.next()
      if (r.done === true || done === at) throw new Error('refused')
      yield r.value
    }
  }
  return { ...steps, steps: failing() }
}

const underHome = (s: WorkspaceSession) => ctx(s).db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(HOME) as number
const pastedIn = (text: string) => [...text.matchAll(/^\*+ pasted row \d+$/gmu)].length

describe('a large write of your own in a session', () => {
  it('changes no file while it runs, and one save after it writes it whole', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const before = files()
    const log = vi.spyOn(console, 'log')
    let answered = false
    const answer = write(s, making(300)).then(a => {
      answered = true
      return a
    })
    // The first slice ran in the call's own task: the transaction is open, and a call made now waits.
    expect(ctx(s).db.inTransaction).toBe(true)
    expect(present(ctx(s).line).busy).toBe(true)
    const behind = present(ctx(s).line).turn(() => underHome(s))
    // 300 steps, 5 ms between two: a second and a half, past the save's own second of quiet.
    for (let ms = 0; ms < 1_400; ms += 100) {
      await vi.advanceTimersByTimeAsync(100)
      expect(answered).toBe(false)
      expect(ctx(s).db.inTransaction).toBe(true)
      expect(files()).toEqual(before)
    }
    await vi.advanceTimersByTimeAsync(200)
    expect((await answer).receipts).toHaveLength(300)
    expect(ctx(s).db.inTransaction).toBe(false)
    // The call that waited read it whole.
    expect(await behind).toBe(301)
    // Written to the index, marked, and not yet in the files.
    expect(marked(s)).toBe(true)
    expect(files()).toEqual(before)
    await vi.advanceTimersByTimeAsync(1_200)
    expect(pastedIn(home())).toBe(300)
    expect(marked(s)).toBe(false)
    expect(log.mock.calls.filter(call => /^\[org\] saved \d+ files? /u.test(String(call[0])))).toHaveLength(1)
    expect(log.mock.calls.filter(call => String(call[0]).startsWith('[org] a large write (add, 300) ran in 301 slices'))).toHaveLength(1)
    // And the idle check finds every file as the index would write it.
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it('a quit in the middle of it finishes it first: every row is in the files', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const answer = write(s, making(300))
    await vi.advanceTimersByTimeAsync(200)
    expect(ctx(s).db.inTransaction).toBe(true)
    expect(pastedIn(home())).toBe(0)
    await s.quit(0)
    session = null
    expect(pastedIn(home())).toBe(300)
    expect((await answer).receipts).toHaveLength(300)
    expect(divergence()).toBe(false)
  })

  it('a refused edit leaves the files and the index as they were', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const before = { files: files(), rows: rows(ctx(s).db) }
    const edit = making(300)
    // Its 200th op names a row that isn't there.
    edit.ops[199] = { kind: 'trash', blockId: newBlockId(), placementId: randomUUID(), parentId: HOME }
    const refused = expect(write(s, edit)).rejects.toThrow(/The row moved since the edit was made/u)
    await vi.advanceTimersByTimeAsync(600)
    expect(underHome(s)).toBeGreaterThan(50)
    await vi.advanceTimersByTimeAsync(600)
    await refused
    expect(ctx(s).db.inTransaction).toBe(false)
    expect(present(ctx(s).line).busy).toBe(false)
    expect(rows(ctx(s).db)).toEqual(before.rows)
    expect(files()).toEqual(before.files)
    // The save its slices asked for finds nothing to write, and the index's mark goes with it.
    await vi.advanceTimersByTimeAsync(1_500)
    expect(files()).toEqual(before.files)
    expect(marked(s)).toBe(false)
    // A row typed after it is saved as any.
    updateBlock(ctx(s), NOTE, 'Typed after the refusal', null)
    await vi.advanceTimersByTimeAsync(1_500)
    expect(home()).toContain('Typed after the refusal')
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it('waits for a save in flight to land, and the calls behind it wait with it', { timeout: 30_000 }, async () => {
    process.env['ALEPH_SAVE_POOL_BYTES'] = '0'
    const s = start()
    await vi.advanceTimersByTimeAsync(70_000)
    // Typed, and its save come due: its bytes are in the thread pool, and the call returned before they land.
    updateBlock(ctx(s), NOTE, 'In flight', null)
    vi.advanceTimersByTime(1_000)
    expect(home()).not.toContain('In flight')
    const answer = write(s, making(120))
    const behind = present(ctx(s).line).turn(() => underHome(s))
    // Nothing of it has started.
    expect(ctx(s).db.inTransaction).toBe(false)
    expect(underHome(s)).toBe(1)
    expect(present(ctx(s).line).busy).toBe(true)
    // Real time for the pool: the save lands, with none of the write's rows, and the write starts in its landing.
    await vi.waitFor(() => { expect(home()).toContain('In flight') }, { interval: 1, timeout: 4_000 })
    expect(pastedIn(home())).toBe(0)
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await answer).receipts).toHaveLength(120)
    expect(await behind).toBe(121)
    await vi.advanceTimersByTimeAsync(1_500)
    await vi.waitFor(() => { expect(pastedIn(home())).toBe(120) }, { interval: 5, timeout: 4_000 })
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })
  it('a settings write made while it runs lands after it, and stays when the write is refused', { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const was = readWorkspaceSettings(folder()).previews
    // As the window's channel writes them (`aleph:set_previews_on`): at its turn in the line.
    let rowsThen = -1
    const set = (on: boolean) =>
      inLine(ctx(s), () => {
        rowsThen = underHome(s)
        return writeWorkspaceSettings(folder(), { previews: { ...was, on } })
      })
    // A write that commits: the settings go in once its 120 rows are all there.
    const answer = write(s, making(120))
    await vi.advanceTimersByTimeAsync(200)
    expect(db.inTransaction).toBe(true)
    const first = set(!was.on)
    expect(first).toBeInstanceOf(Promise)
    expect(settingsFromIndex(db).previews.on).toBe(was.on)
    await vi.advanceTimersByTimeAsync(600)
    await answer
    expect((await first).previews.on).toBe(!was.on)
    expect(rowsThen).toBe(121)
    expect(settingsFromIndex(db).previews.on).toBe(!was.on)

    // A write that is refused: the settings written behind it stay.
    const edit = making(300)
    edit.ops[199] = { kind: 'trash', blockId: newBlockId(), placementId: randomUUID(), parentId: HOME }
    const refused = expect(write(s, edit)).rejects.toThrow(/The row moved since the edit was made/u)
    await vi.advanceTimersByTimeAsync(300)
    expect(db.inTransaction).toBe(true)
    const second = set(was.on)
    expect(settingsFromIndex(db).previews.on).toBe(!was.on)
    await vi.advanceTimersByTimeAsync(1_000)
    await refused
    expect((await second).previews.on).toBe(was.on)
    // Written after the rollback, to the index as the write left it: 121 rows.
    expect(rowsThen).toBe(121)
    expect(settingsFromIndex(db).previews.on).toBe(was.on)
    // And they reach the folder's file, as any change of the settings does.
    await vi.advanceTimersByTimeAsync(3_000)
    expect(readSettingsJson(JSON.parse(readFileSync(settingsPath(folder()), 'utf8'))).previews.on).toBe(was.on)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it("a refused undo and a refused redo leave the rows held for a redo as they were: the paste's undo and redo still go whole", { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const text = Array.from({ length: 150 }, (_, i) => `* pasted row ${i + 1}\n`).join('')
    const { receipt } = pasteRows(ctx(s), { target: { kind: 'end', parentId: HOME }, payload: null, text, asClones: false })
    await vi.advanceTimersByTimeAsync(1_500)
    expect(pastedIn(home())).toBe(150)
    const large = async <T,>(steps: WriteSteps<T>) => {
      const refused = expect(present(ctx(s).line).long(db, steps, fn => fn())).rejects.toThrow('refused')
      await vi.advanceTimersByTimeAsync(1_000)
      await refused
    }
    const held = () => receipt.created.filter(r => isHeld(db, r.blockId)).length
    // The undo refused at its 100th row: every row is in the index again, and none is held.
    await large(refusedAt(undoPasteRowsSteps(ctx(s), receipt), 100))
    expect(underHome(s)).toBe(151)
    expect(held()).toBe(0)
    undoPasteRows(ctx(s), receipt)
    expect(underHome(s)).toBe(1)
    expect(held()).toBe(150)
    // The redo refused at its 100th row: the rows it brought back are gone again, and held again.
    await large(refusedAt(redoPasteRowsSteps(ctx(s), receipt), 100))
    expect(underHome(s)).toBe(1)
    expect(held()).toBe(150)
    redoPasteRows(ctx(s), receipt)
    expect(underHome(s)).toBe(151)
    await vi.advanceTimersByTimeAsync(1_500)
    expect(pastedIn(home())).toBe(150)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })
  // Step 6 (E25): a landing ends with the document's log, which holds what
  // the files hold when the role names them. The log step translated
  // whatever the ticks had not read, in one task; the wait is now before the
  // save, and the ticks do the reading.
  it("a save that comes due behind the document's records waits for its translator, and lands with every record in this device's log", { timeout: 60_000 }, async () => {
    // The document's ticks on the real event loop, each timed by the real
    // clock, and the session's timers the test's: a save can come due
    // between two ticks, as it does once a write names thousands of rows.
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
    const turn = () => new Promise<void>(resolve => setImmediate(resolve))
    const row = (i: number) => `fc000000-0000-4000-a001-${i.toString(16).padStart(12, '0')}`
    const ids = Array.from({ length: 300 }, (_, i) => row(i))
    writeFolderText(
      folder(),
      `${ORG}${ids.map((id, i) => `*** Row ${i}  :proj:\n${drawer(id)}`).join('')}` +
        `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** proj\n${drawer('fc000000-0000-4000-a000-000000000002')}`,
    )
    // The session's document, from its first call; and what it had left to read at each landing's log step.
    const opened = vi.spyOn(WorkspaceDocument.prototype, 'open')
    const waits = vi.spyOn(WorkspaceDocument.prototype, 'whenCaughtUp')
    const leftAtSaved: number[] = []
    const saved = WorkspaceDocument.prototype.saved
    vi.spyOn(WorkspaceDocument.prototype, 'saved').mockImplementation(function (this: WorkspaceDocument) {
      leftAtSaved.push(this.backlog())
      saved.call(this)
    })
    const s = start()
    const doc = opened.mock.contexts[0] as WorkspaceDocument
    const { db } = ctx(s)
    // Its seed and its base, written in ticks of their own.
    for (let i = 0; i < 20_000 && (doc.store.meta('seeded') !== '1' || doc.folder.latestBase() === null); i++) await turn()
    expect(doc.folder.latestBase()).not.toBeNull()
    await settle(s)
    while (doc.backlog() > 0) await turn()
    const carriers = () => db.prepare("SELECT COUNT(*) FROM block_tags WHERE tag = 'proj'").pluck().get() as number
    expect(carriers()).toBe(300)
    // What a second computer loads: the files as they stand, every row tagged.
    const tagged = renderWorkspace(db).text
    const before = files()
    // A tagged row is the Library's, written there in full, with a link line under Home.
    const tagLines = (of: Record<string, string>) => [...Object.values(of).join('\n').matchAll(/^\*+ Row \d+ +:proj:$/gmu)].length
    expect(tagLines(before)).toBe(300)
    waits.mockClear()
    leftAtSaved.length = 0
    // How far the logs go, as the role asks at a landing to name its files with it (`role.wrote`).
    const named = vi.spyOn(WorkspaceDocument.prototype, 'heardVersion')

    // The tag off the 300 rows, in slices. The document is parked for the
    // write's length: the event loop turns in the middle of it, and it reads
    // none of a write that may still roll back.
    const answer = present(ctx(s).line).long(db, removeTagFromBlocksSteps(ctx(s), 'proj', ids), fn => fn())
    for (let i = 0; i < 100; i++) vi.advanceTimersByTime(5)
    expect(db.inTransaction).toBe(true)
    expect(carriers()).toBeLessThan(250)
    for (let i = 0; i < 10; i++) await turn()
    expect(doc.backlog()).toBe(0)
    for (let i = 0; i < 400 && db.inTransaction; i++) vi.advanceTimersByTime(5)
    expect(db.inTransaction).toBe(false)
    expect(carriers()).toBe(0)
    expect(doc.backlog()).toBeGreaterThanOrEqual(300)

    // Its save comes due, a second after the last slice: it waits for the translator, and no timer brings it back.
    vi.advanceTimersByTime(1_000)
    expect(waits).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(10_000)
    expect(files()).toEqual(before)
    expect(leftAtSaved).toEqual([])

    // The ticks read it, each for 25 ms at most; the one that reads the last record calls the save back.
    expect(await answer).toHaveLength(300)
    let ticks = 0
    for (; ticks < 20_000 && doc.backlog() > 0; ticks++) {
      expect(files()).toEqual(before)
      await turn()
    }
    expect(doc.backlog()).toBe(0)
    expect(ticks).toBeGreaterThan(0)
    // Still only in the index, which keeps its mark until the files hold it.
    expect(files()).toEqual(before)
    expect(marked(s)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(tagLines(files())).toBe(0)
    expect([...home().matchAll(/^\* Row \d+$/gmu)]).toHaveLength(300)
    expect(marked(s)).toBe(false)
    // The landing's log step had nothing left to translate.
    expect(leftAtSaved).toEqual([0])

    // The role named its files with how far its own log goes: the whole of it.
    // (Alone in the folder it keeps its file for later: what the landing named is read from the role's ask.)
    const own = present(doc.folder.logs().at(-1))
    expect(named.mock.results).toHaveLength(1)
    expect((present(named.mock.results[0]).value as Record<string, [string, number]>)[doc.identity.id]).toEqual([own.day, own.size])
    // And that log holds a record for each of the 300: a second computer, its
    // index loaded from the files as they stood, every row tagged, joins from
    // the base and the logs, and holds what this one does.
    const zone = readIndexZone(db)
    const dir = join(root, 'second')
    const second = openDatabase(dir)
    let joined: WorkspaceDocument | null = null
    try {
      loadWorkspace(second, tagged, { zone })
      expect(second.prepare("SELECT COUNT(*) FROM block_tags WHERE tag = 'proj'").pluck().get()).toBe(300)
      joined = new WorkspaceDocument(second, { dir, folder: folder(), zone, later: () => {}, writes: () => false })
      joined.open()
      joined.settle()
      expect(joined.store.takeOutbox()).toEqual([])
      expect(second.prepare("SELECT COUNT(*) FROM block_tags WHERE tag = 'proj'").pluck().get()).toBe(0)
      expect(differences(documentState(joined.store), documentState(doc.store))).toEqual([])
      expect(differences(indexState(second), indexState(db))).toEqual([])
      // Each list's kept counts, after the large write here and the join there (EA15b part 5b).
      for (const index of [db, second]) expect(listRowsApart(index)).toBe('')
    } finally {
      joined?.close()
      second.close()
    }

    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })
})

// Cancel (EA15d part 4, docs/plans/ea15d-waiting-screens.md, §4.2): the
// window's Cancel or Esc rolls the write back from its first slice to its
// last, as a refused write rolls back. The index, every kept view the
// session holds and the files are as they were, and a fresh build of the
// files holds what the index holds, as kept-index.test.ts compares them.
describe('a large write of your own, cancelled', () => {
  /** The session's write line. */
  const lineOf = (s: WorkspaceSession) => {
    const line = ctx(s).line
    if (line === undefined) throw new Error('the session has no write line')
    return line
  }

  /**
   * The write's number, as the window heard it. Before its first report,
   * 100 ms in, the window has heard nothing: the session's first large
   * write is number 1, which its end then names.
   */
  const heardId = (): number => heard.progress.find(p => !p.ended)?.id ?? 1

  /** A fresh index built from the folder's files, as kept-index.test.ts builds it, and what it holds. */
  function rebuilt(zone: string) {
    const opened = openWorkspaceIndex(join(root, 'rebuilt'), folder(), {
      load: (db, content, trash) => {
        loadWorkspace(db, content, { trash, zone })
      },
      loadVersion: 'b',
      zone,
    })
    if (!opened.ok) throw opened.error
    try {
      return graphOf(opened.db)
    } finally {
      opened.db.close()
    }
  }

  for (const [at, slices] of [['its first slice', 1], ['a middle slice', 150], ['its last slice', 300]] as const) {
    it(`at ${at}: the index, its kept views and the files as before, a fresh build alike, and no row held`, { timeout: 30_000 }, async () => {
      const s = start()
      await settle(s)
      const { db } = ctx(s)
      const before = { files: files(), rows: rows(db), graph: graphOf(db), days: await ctx(s).days?.list(db) }
      const refusal = write(s, making(300)).then(() => null, (err: unknown) => err)
      // The first slice ran in the call's own task; each after it 5 ms later.
      for (let ran = 1; ran < slices; ran++) await vi.advanceTimersByTimeAsync(5)
      expect(underHome(s)).toBe(1 + slices)
      await vi.advanceTimersByTimeAsync(0)
      expect(lineOf(s).cancel(heardId())).toBe(true)
      await vi.advanceTimersByTimeAsync(5)
      expect(isLongWriteCancelled(await refusal)).toBe(true)
      // No slice ran after the cancel.
      expect(db.inTransaction).toBe(false)
      expect(lineOf(s).busy).toBe(false)
      expect(heard.progress.at(-1)).toMatchObject({ id: 1, ended: true, outcome: 'cancelled', cancellable: false, total: 300 })
      expect(rows(db)).toEqual(before.rows)
      expect(graphDiff(graphOf(db), before.graph)).toBe('')
      expect(listRowsApart(db)).toBe('')
      // The session's kept Calendar days read as before: its kept views were let go and read again.
      expect(await ctx(s).days?.list(db)).toEqual(before.days)
      // The save its slices asked for writes nothing.
      await vi.advanceTimersByTimeAsync(1_500)
      expect(files()).toEqual(before.files)
      expect(marked(s)).toBe(false)
      // And a fresh build of the files holds what the index holds.
      expect(graphDiff(graphOf(db), rebuilt(readIndexZone(db)))).toBe('')
      await vi.advanceTimersByTimeAsync(40_000)
      expect(divergence()).toBe(false)
    })
  }

  it("a cancelled undo and a cancelled redo leave the rows held for a redo as they were: the paste's undo and redo still go whole", { timeout: 30_000 }, async () => {
    const s = start()
    await settle(s)
    const { db } = ctx(s)
    const text = Array.from({ length: 150 }, (_, i) => `* pasted row ${String(i + 1)}\n`).join('')
    const { receipt } = pasteRows(ctx(s), { target: { kind: 'end', parentId: HOME }, payload: null, text, asClones: false })
    await vi.advanceTimersByTimeAsync(1_500)
    expect(pastedIn(home())).toBe(150)
    const held = () => receipt.created.filter(r => isHeld(db, r.blockId)).length
    /** `steps` through the line, cancelled after 100 of its slices. */
    const cancelled = async <T,>(steps: WriteSteps<T>) => {
      heard.progress.length = 0
      const refusal = lineOf(s).long(db, steps, fn => fn()).then(() => null, (err: unknown) => err)
      for (let ran = 1; ran < 100; ran++) await vi.advanceTimersByTimeAsync(5)
      expect(lineOf(s).cancel(heardId())).toBe(true)
      await vi.advanceTimersByTimeAsync(5)
      expect(isLongWriteCancelled(await refusal)).toBe(true)
    }
    // The undo cancelled: every row is in the index again, and none is held.
    await cancelled(undoPasteRowsSteps(ctx(s), receipt))
    expect(underHome(s)).toBe(151)
    expect(held()).toBe(0)
    undoPasteRows(ctx(s), receipt)
    expect(underHome(s)).toBe(1)
    expect(held()).toBe(150)
    // The redo cancelled: the rows it brought back are gone again, and held again.
    await cancelled(redoPasteRowsSteps(ctx(s), receipt))
    expect(underHome(s)).toBe(1)
    expect(held()).toBe(150)
    redoPasteRows(ctx(s), receipt)
    expect(underHome(s)).toBe(151)
    await vi.advanceTimersByTimeAsync(1_500)
    expect(pastedIn(home())).toBe(150)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })
})

// A large write of your own in a session (EA15b part 3,
// docs/plans/ea15-the-budgets.md, `services/write-line.ts`): it runs in
// slices inside one transaction, and the session parks what would write the
// index or read it whole until it ends. No file changes while it runs, and
// one save after it writes it whole; a quit in the middle finishes it first;
// a refused write leaves the files and the index as they were; and it waits
// for a save in flight to land.
//
// A slice here is one step, with 5 ms between two (`ALEPH_SLICE_MS=0`,
// `ALEPH_SLICE_PAUSE_MS=5`): the clock is the test's, so a slice sized by
// time would never end.

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { generateNKeysBetween, newBlockId, type OutlineEdit, type OutlineEditAnswer, type OutlineOp } from '@aleph/shared'
import { writeFolderText } from './org-sync/test-support.js'
import { readOrgFileState } from './org-file-state.js'
import { updateBlock } from './services/blocks.js'
import { outlineEditSteps } from './services/outline-edit.js'
import { pasteRows, redoPasteRows, redoPasteRowsSteps, undoPasteRows, undoPasteRowsSteps } from './services/paste-rows.js'
import { isHeld } from './services/take-away.js'
import { inLine, type WriteSteps } from './services/write-line.js'
import { readSettingsJson, readWorkspaceSettings, settingsFromIndex, settingsPath, writeWorkspaceSettings } from './workspace-settings.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

const env = vi.hoisted(() => {
  const was = { slice: process.env['ALEPH_SLICE_MS'], pause: process.env['ALEPH_SLICE_PAUSE_MS'] }
  process.env['ALEPH_SLICE_MS'] = '0'
  process.env['ALEPH_SLICE_PAUSE_MS'] = '5'
  return was
})

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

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

const ctx = (s: WorkspaceSession) => s.getCtx()!
const marked = (s: WorkspaceSession) => readOrgFileState(ctx(s).db)!.dirty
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
  ctx(s).line!.long(ctx(s).db, outlineEditSteps(ctx(s), edit), fn => fn())

/** `steps`, refused at its step `at`. */
function refusedAt<T>(steps: WriteSteps<T>, at: number): WriteSteps<T> {
  const inner = steps.steps
  function* failing(): Generator<number, T, void> {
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
    expect(ctx(s).line!.busy).toBe(true)
    const behind = ctx(s).line!.turn(() => underHome(s))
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
    expect(log.mock.calls.filter(call => /^\[org\] a large write \(add, 300\) ran in 301 slices/u.test(String(call[0])))).toHaveLength(1)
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
    expect(ctx(s).line!.busy).toBe(false)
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
    const behind = ctx(s).line!.turn(() => underHome(s))
    // Nothing of it has started.
    expect(ctx(s).db.inTransaction).toBe(false)
    expect(underHome(s)).toBe(1)
    expect(ctx(s).line!.busy).toBe(true)
    // Real time for the pool: the save lands, with none of the write's rows, and the write starts in its landing.
    await vi.waitFor(() => expect(home()).toContain('In flight'), { interval: 1, timeout: 4_000 })
    expect(pastedIn(home())).toBe(0)
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await answer).receipts).toHaveLength(120)
    expect(await behind).toBe(121)
    await vi.advanceTimersByTimeAsync(1_500)
    await vi.waitFor(() => expect(pastedIn(home())).toBe(120), { interval: 5, timeout: 4_000 })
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
      const refused = expect(ctx(s).line!.long(db, steps, fn => fn())).rejects.toThrow('refused')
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
})

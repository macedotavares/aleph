// Nothing for nothing (EA3, docs/plans/efficiency-refactor.md; E5 in
// docs/efficiency-audit.md): a write that changes nothing the file holds
// leaves no trace. An open on an unchanged workspace and a visit to a day it
// has write nothing into the folder and commit no version; a write that
// changes nothing asks for no save and tells no window; and a save whose
// text is the file's writes nothing and cues no version or snapshot.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFolderText } from './org-sync/test-support.js'
import { notifyGraphChanged } from './ipc/graph-changed.js'
import { readOrgFileState } from './org-file-state.js'
import { getOrCreateDate, getOrCreateToday } from './services/calendar-dates.js'
import { updateBlock } from './services/block-edits.js'
import { workspaceKey } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { createGit } from './history/git.js'
import { HISTORY_REPO } from './history/workspace-history.js'
import { GIT } from '../../test-support/session-waits.js'
import { present } from '@aleph/shared'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('./ipc/graph-changed.js', async original => ({
  ...(await original<typeof import('./ipc/graph-changed.js')>()),
  notifyGraphChanged: vi.fn(),
}))

const NOTE = 'ee000000-0000-4000-a000-000000000001'
const DAY = 'ee000000-0000-4000-a000-000000000004'
const stamp = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}*** 2026
${drawer('ee000000-0000-4000-a000-000000000002')}**** 2026-10 October
${drawer('ee000000-0000-4000-a000-000000000003')}***** 2026-10-08 Thursday
${drawer(DAY)}****** Written on the day
${drawer('ee000000-0000-4000-a000-000000000005')}`

let root: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-nothing-for-nothing-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  vi.useFakeTimers()
  // Today is the workspace's day, so the open finds it.
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
  vi.mocked(notifyGraphChanged).mockClear()
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})

const folder = () => join(root, 'workspace')
const orgPath = () => join(folder(), 'home.org')

function start(): WorkspaceSession {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, undefined, undefined, GIT)
  s.open({ path: orgPath(), dir: folder(), status: 'ready' })
  session = s
  return s
}

/** Every file in the workspace folder, `.aleph/` included, by its size and time. */
function folderState(dir = folder()): Record<string, string> {
  const out: Record<string, string> = {}
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    const st = statSync(path)
    out[path.slice(dir.length + 1)] = `${st.size} ${st.mtimeMs}`
  }
  return out
}

const versions = () =>
  createGit(GIT, join(root, 'app', 'workspaces', workspaceKey(folder()), HISTORY_REPO))
    .runSync(['rev-list', '--count', 'main'])
    .trim()

/** A minute and more on the clock: the saves, the snapshot, the idle check and History's commit. */
async function laterWork(s: WorkspaceSession): Promise<void> {
  await vi.advanceTimersByTimeAsync(70_000)
  await present(present(s.getCtx()).history).settled()
}

describe('nothing for nothing', () => {
  it('an open on an unchanged workspace and a visit to its day write nothing into the folder and commit no version', async () => {
    // The first open rewrites a file Aleph didn't write, and its snapshot follows.
    let s = start()
    await laterWork(s)
    s.close()
    const before = folderState()
    const kept = versions()

    // The first open's own notices are behind us: only the second open is counted.
    vi.mocked(notifyGraphChanged).mockClear()
    s = start()
    getOrCreateToday(present(s.getCtx()))
    getOrCreateDate(present(s.getCtx()), 2026, 10, 8)
    await laterWork(s)
    expect(notifyGraphChanged).not.toHaveBeenCalled()
    s.close()
    session = null
    expect(folderState()).toEqual(before)
    expect(versions()).toBe(kept)
  })

  it('a write that changes nothing the file holds asks for no save and tells no window', async () => {
    const s = start()
    await laterWork(s)
    const ctx = present(s.getCtx())
    const before = folderState()
    vi.mocked(notifyGraphChanged).mockClear()

    ctx.db.prepare('UPDATE blocks SET content = content WHERE id = ?').run(NOTE)
    ctx.requestOrgSync()
    expect(notifyGraphChanged).not.toHaveBeenCalled()
    expect(readOrgFileState(ctx.db)?.dirty).toBe(false)
    await laterWork(s)
    expect(folderState()).toEqual(before)

    // A change asks for its save and tells the windows, as before.
    updateBlock(ctx, NOTE, 'Typed in Aleph', null)
    expect(notifyGraphChanged).toHaveBeenCalledTimes(1)
    expect(readOrgFileState(ctx.db)?.dirty).toBe(true)
  })

  it('a save whose text is the file’s writes nothing, and cues no version and no snapshot', async () => {
    const s = start()
    await laterWork(s)
    const ctx = present(s.getCtx())
    const before = folderState()
    const kept = versions()

    // Typed and taken back within the save's second, in the minute the note
    // was written: its `:UPDATED:` stays as the file has it.
    vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 30))
    updateBlock(ctx, NOTE, 'A second thought', null)
    updateBlock(ctx, NOTE, 'A note worth keeping', null)
    await laterWork(s)
    expect(readOrgFileState(ctx.db)?.dirty).toBe(false)
    expect(folderState()).toEqual(before)
    expect(versions()).toBe(kept)
  })
})

// A rename's catch-up in a session (EA15b part 2c,
// docs/plans/ea15-the-budgets.md, Part 2): the save writes the renamed
// node's own heading at once, and its holders' headings once the writes
// pause, a few files a step, a write in between going first. A quit writes
// as far as its hold allows and the next launch the rest; History's versions,
// the check at quit and a rebuild from the files wait for it, so none of
// them reads a file half caught up, where the old name reads as a label of
// your own.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { writeFolderText, graphOf, graphDiff } from './org-sync/test-support.js'
import { loadFiles } from './org-sync/load-files.js'
import { LOAD_STAMP } from './org-sync/load-version.js'
import { openWorkspaceIndex } from './open-workspace.js'
import { updateBlock } from './services/blocks.js'
import { settleLabels } from './services/labels.js'
import { trashBlock } from './services/trash.js'
import { workspaceIndexDir, workspaceKey } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { createGit } from './history/git.js'
import { HISTORY_REPO } from './history/workspace-history.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const GIT = fileURLToPath(new URL('../../node_modules/dugite/git/bin/git', import.meta.url))
const NODE = 'ca000000-0000-4000-a000-000000000001'
const FIELD = 'ca000000-0000-4000-a000-000000000002'
const ON_HOME = 'ca000000-0000-4000-a000-000000000003'
const OTHER = 'ca000000-0000-4000-a000-000000000004'
const page = (m: number, n: number) => `ca000000-0000-4000-a${String(m).padStart(3, '0')}-${String(n).padStart(12, '0')}`
const drawer = (id: string, created: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n${extra}:END:\n`
const AT = '[2026-01-05 Mon 09:00]'
const MONTHS = [1, 2, 3, 4, 5, 6].map(m => `library/2026-0${m}.org`)

/**
 * Phase 1, named by a task on Home and by six months of Library pages, three
 * a month: seven files of holders, which the catch-up writes four a step, in
 * the order its holders were made (EA15b part 2d): January's pages, the task
 * on Home, made on 5 January, February's and March's; then the last three
 * months. Named by values, Phase 1 is filed in the Library, in December's
 * file, with its line on Home.
 */
function source(): string {
  const value = `:fase: [[id:${NODE}][Phase 1]]\n`
  let text = `* Root\n${drawer(ROOT_BLOCK_ID, AT)}** Home\n${drawer(HOME_BLOCK_ID, AT)}`
  text += `*** Phase 1\n${drawer(NODE, '[2025-12-01 Mon 09:00]')}*** A task on Home\n${drawer(ON_HOME, AT, value)}*** Another row\n${drawer(OTHER, AT)}`
  text += `** Library\n${drawer(LIBRARY_BLOCK_ID, AT)}`
  for (let m = 1; m <= 6; m++) for (let n = 0; n < 3; n++) text += `*** Page ${m}.${n}\n${drawer(page(m, n), `[2026-0${m}-0${n + 1} Thu 10:00]`, value)}`
  return text + `** Properties\n${drawer(PROPERTIES_BLOCK_ID, AT)}*** fase\n${drawer(FIELD, AT, ':TYPE: free\n')}`
}

let root: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-labels-catch-up-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), source())
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})

const folder = () => join(root, 'workspace')
const app = () => join(root, 'app')

function start(): WorkspaceSession {
  const s = createWorkspaceSession(app(), 'build-1', undefined, undefined, undefined, GIT)
  s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
  session = s
  return s
}

/**
 * The launch's quiet stretch, and a save of Home's file, which the writer
 * then holds: a file it holds renders only the headings the writes reach.
 */
async function settle(s: WorkspaceSession): Promise<void> {
  await vi.advanceTimersByTimeAsync(70_000)
  updateBlock(s.getCtx()!, OTHER, 'Another row, typed', null)
  await vi.advanceTimersByTimeAsync(1_500)
}

const read = (path: string) => readFileSync(join(folder(), path), 'utf8')
/** The labels the files give Phase 1 in its holders' fields, file by file. */
const labelsIn = (text: string) => [...text.matchAll(new RegExp(`^:fase: \\[\\[id:${NODE}\\]\\[([^\\]]*)\\]\\]$`, 'gmu'))].map(m => m[1]!)
const holderFiles = () => [...MONTHS, 'home.org']
const filesSay = () => Object.fromEntries(holderFiles().map(path => [path, [...new Set(labelsIn(read(path)))]]))
const behind = (s: WorkspaceSession) => s.getCtx()!.db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get() as number
const divergence = () => existsSync(join(workspaceIndexDir(app(), folder()), 'org-write-divergence.log'))

const git = () => createGit(GIT, join(app(), 'workspaces', workspaceKey(folder()), HISTORY_REPO))
const settled = (s: WorkspaceSession) => s.getCtx()!.history!.settled()
/**
 * Each version that holds a file half caught up: a holder's label that is
 * neither its node's name in that version nor a name it never had.
 */
function halfVersions(): string[] {
  const g = git()
  const half: string[] = []
  for (const commit of g.runSync(['log', '--format=%H', 'main']).split('\n').filter(c => c !== '')) {
    const paths = g.runSync(['ls-tree', '-r', '--name-only', commit]).split('\n').filter(p => p.endsWith('.org'))
    const texts = paths.map(path => g.runSync(['cat-file', 'blob', `${commit}:${path}`]))
    const name = texts.map(t => new RegExp(`^\\*+ (.*)\\n:PROPERTIES:\\n:ID: ${NODE}$`, 'mu').exec(t)?.[1]).find(n => n !== undefined)
    if (name === undefined) continue
    if (texts.some(t => labelsIn(t).some(label => label !== name))) half.push(commit)
  }
  return half
}

describe("a rename's holders in a session (EA15b part 2c)", () => {
  it('writes the node at once and its holders once the writes pause, a few files a step; a write in between goes first', async () => {
    const s = start()
    await settle(s)
    updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local', null)
    // The save: the node's own heading, its line on Home, and no holder's file.
    await vi.advanceTimersByTimeAsync(1_000)
    expect(read('library/2025-12.org')).toContain('* Phase 1 — Local\n')
    expect(filesSay()).toEqual(Object.fromEntries(holderFiles().map(path => [path, ['Phase 1']])))
    expect(behind(s)).toBe(1)
    // A write before the first step: the step waits for its save.
    await vi.advanceTimersByTimeAsync(10)
    updateBlock(s.getCtx()!, OTHER, 'Typed between', null)
    await vi.advanceTimersByTimeAsync(500)
    expect(filesSay()).toEqual(Object.fromEntries(holderFiles().map(path => [path, ['Phase 1']])))
    // Its save lands, then the steps: three months and Home, then the last three.
    await vi.advanceTimersByTimeAsync(500)
    expect(read('home.org')).toContain('Typed between')
    await vi.advanceTimersByTimeAsync(25)
    expect(filesSay()).toEqual({
      ...Object.fromEntries(MONTHS.map((path, i) => [path, [i < 3 ? 'Phase 1 — Local' : 'Phase 1']])),
      'home.org': ['Phase 1 — Local'],
    })
    expect(behind(s)).toBe(1)
    await vi.advanceTimersByTimeAsync(25)
    expect(filesSay()).toEqual(Object.fromEntries(holderFiles().map(path => [path, ['Phase 1 — Local']])))
    expect(behind(s)).toBe(0)
    // And the idle check finds every file as the index would write it.
    await vi.advanceTimersByTimeAsync(40_000)
    expect(divergence()).toBe(false)
  })

  it('a row left while the holders are behind cuts its version once the catch-up ends: no version holds a file half caught up', { timeout: 30_000 }, async () => {
    const s = start()
    await settled(s)
    await settle(s)
    await vi.advanceTimersByTimeAsync(40_000)
    await settled(s)
    const before = git().runSync(['log', '--format=%H', 'main']).split('\n').filter(c => c !== '').length
    updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local', null)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(behind(s)).toBe(1)
    s.getCtx()!.cutVersion!()
    await settled(s)
    expect(git().runSync(['log', '--format=%H', 'main']).split('\n').filter(c => c !== '')).toHaveLength(before)
    await vi.advanceTimersByTimeAsync(100)
    expect(behind(s)).toBe(0)
    await settled(s)
    expect(git().runSync(['log', '--format=%H', 'main']).split('\n').filter(c => c !== '')).toHaveLength(before + 1)
    expect(halfVersions()).toEqual([])
    // And opening History, with a rename's holders behind, writes them first.
    updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local single player', null)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(behind(s)).toBe(1)
    // Its steps take a turn each, which the faked timers give.
    const opened = s.getCtx()!.settleVersion!()
    await vi.advanceTimersByTimeAsync(10)
    await opened
    expect(behind(s)).toBe(0)
    expect(filesSay()).toEqual(Object.fromEntries(holderFiles().map(path => [path, ['Phase 1 — Local single player']])))
    expect(halfVersions()).toEqual([])
  })

  it('a quit mid-catch-up writes a step, and the next launch the rest; the kept index is the one a rebuild of the files makes', { timeout: 30_000 }, async () => {
    let s = start()
    await settled(s)
    await settle(s)
    updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local', null)
    await vi.advanceTimersByTimeAsync(1_000)
    // A quit with no time to spare: one step, the first three months and Home.
    await s.quit(0)
    session = null
    expect(filesSay()).toEqual({
      ...Object.fromEntries(MONTHS.map((path, i) => [path, [i < 3 ? 'Phase 1 — Local' : 'Phase 1']])),
      'home.org': ['Phase 1 — Local'],
    })
    // Its check left the last three months' files alone, the old name in their holders' lines.
    expect(divergence()).toBe(false)
    expect(halfVersions()).toEqual([])

    s = start()
    expect(behind(s)).toBe(1)
    await vi.advanceTimersByTimeAsync(1_100)
    expect(behind(s)).toBe(0)
    expect(filesSay()).toEqual(Object.fromEntries(holderFiles().map(path => [path, ['Phase 1 — Local']])))
    await settled(s)
    expect(halfVersions()).toEqual([])
    // History's newest version holds what the folder does.
    for (const path of holderFiles()) expect(git().runSync(['cat-file', 'blob', `main:${path}`])).toBe(read(path))
    s.close()
    session = null

    // The kept index, opened again with no load, against a rebuild of the files.
    const zone = hostTimeZone()
    const opts = { load: (db: Database, content: string, trash: string) => loadFiles(db, content, { zone, trash }), loadVersion: LOAD_STAMP, zone }
    const kept = openWorkspaceIndex(workspaceIndexDir(app(), folder()), folder(), opts)
    if (!kept.ok) throw kept.error
    const fresh = openWorkspaceIndex(join(root, 'rebuilt'), folder(), opts)
    if (!fresh.ok) throw fresh.error
    try {
      expect(kept.path).toBe('kept')
      expect(graphDiff(graphOf(kept.db), graphOf(fresh.db))).toBe('')
      const labels = (db: Database) => db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().all(NODE)
      expect(new Set(labels(fresh.db))).toEqual(new Set(['']))
    } finally {
      kept.db.close()
      fresh.db.close()
    }
  })

  // F5 (EA15b part 2d): a row in the trash is written in `.aleph/trash.org`
  // with its fields, and no step writes it, since no org file holds it. The
  // trash file kept the old name until the idle check found it lagging.
  // Before the change the name's assertion is the one that fails, and the
  // test stops there; the "lagged" line after it was not seen failing alone.
  it('a row in the trash that names the node takes the new name with the first step', async () => {
    const TRASHED = 'ca000000-0000-4000-a000-000000000005'
    // Last on Home, after a row that holds no value: the trash file names
    // the row it stood after, and would hear a holder there.
    writeFolderText(
      folder(),
      source().replace('** Library\n', `*** A task for the trash\n${drawer(TRASHED, AT, `:fase: [[id:${NODE}][Phase 1]]\n`)}** Library\n`),
    )
    const s = start()
    await settle(s)
    trashBlock(s.getCtx()!, TRASHED)
    await vi.advanceTimersByTimeAsync(1_500)
    const trashFile = () => readFileSync(join(folder(), '.aleph', 'trash.org'), 'utf8')
    expect(labelsIn(trashFile())).toEqual(['Phase 1'])
    const errors = vi.spyOn(console, 'error')
    try {
      updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local', null, { labels: 'later' })
      await vi.advanceTimersByTimeAsync(1_000)
      settleLabels(s.getCtx()!, NODE)
      await vi.advanceTimersByTimeAsync(1_200)
      expect(behind(s)).toBe(0)
      expect(labelsIn(trashFile())).toEqual(['Phase 1 — Local'])
      await vi.advanceTimersByTimeAsync(40_000)
      expect(errors.mock.calls.map(call => call.map(String).join(' ')).filter(line => line.includes('lagged'))).toEqual([])
      expect(divergence()).toBe(false)
    } finally {
      errors.mockRestore()
    }
  })

  it('Rebuild Index writes the holders first: the rebuilt index reads every label as following its node', async () => {
    const s = start()
    await settle(s)
    updateBlock(s.getCtx()!, NODE, 'Phase 1 — Local', null)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(behind(s)).toBe(1)
    s.open(s.getStatus(), { rebuild: true })
    expect(filesSay()).toEqual(Object.fromEntries(holderFiles().map(path => [path, ['Phase 1 — Local']])))
    const db = s.getCtx()!.db
    expect(new Set(db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().all(NODE))).toEqual(new Set(['']))
    expect(behind(s)).toBe(0)
  })
})

// The folder's copy of the history while a sync service keeps its months' bundles online only
// (macedotavares/aleph-backlog#1421, docs/plans/files-kept-online-only.md). git reads a bundle in a process of its
// own, which downloads it and holds whoever waits on git. So a bundle kept online only is asked for and never read;
// this month's is written neither over it nor beside its placeholder; an earlier month's this computer never read in
// holds this month's back, which would repeat that month's versions; and a computer with no version of its own
// starts none until the folder's have come, since two beginnings never join. These run the git the app ships.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, splitText } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { writeFolderText } from '../org-sync/test-support.js'
import { workspaceKey } from '../workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from '../workspace-session.js'
import { createGit } from './git.js'
import { HISTORY_REPO, historyBundleDir, WorkspaceHistory, type HistoryOptions } from './workspace-history.js'
import { GIT, waitUntil } from '../../../test-support/session-waits.js'
import { download, evict, placeholderOf } from '../../../test-support/icloud-placeholders.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from '../platform.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => (await import('../../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('node:child_process', async (original) =>
  (await import('../../../test-support/dataless-files.js')).withDatalessPrograms(await original<typeof import('node:child_process')>()),
)
// No test can reach a sync service: a case brings the bundle back itself.
vi.mock('../platform.js', async (original) => ({
  ...(await original<typeof import('../platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const ANA = 'af000000-0000-4000-a000-000000000001'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-05 Sat 09:00]\n:END:\n`
const text = (name: string) => `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** ${name}\n${drawer(ANA)}`
const files = (name: string) => splitText(text(name), hostTimeZone())
const SEPTEMBER = Date.UTC(2026, 8, 20, 9)
const OCTOBER = Date.UTC(2026, 9, 8, 9)

let root: string
let folder: string
let clock: number
const open: WorkspaceHistory[] = []
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-bundles-away-'))
  folder = join(root, 'workspace')
  mkdirSync(folder)
  clock = SEPTEMBER
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  session?.close()
  session = null
  for (const h of open.splice(0)) h.close()
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** The history of the computer `name`, over the shared folder. */
function historyOf(name: string, extra: Partial<HistoryOptions> = {}): WorkspaceHistory {
  mkdirSync(join(root, name), { recursive: true })
  const h = present(
    WorkspaceHistory.open({
      gitPath: GIT,
      dir: join(root, name),
      build: 'b1',
      now: () => clock,
      bundles: historyBundleDir(folder),
      zone: 'Europe/Lisbon',
      ...extra,
    }),
  )
  open.push(h)
  return h
}
const bundleOf = (month: string) => join(historyBundleDir(folder), `${month}.bundle`)
const gitOf = (dir: string) => createGit(GIT, join(dir, HISTORY_REPO))
/** Each version's subject in the repo under `dir`, oldest first; none with no version. */
const subjects = (dir: string) =>
  gitOf(dir)
    .runSync(['log', '--reverse', '--format=%s', '--branches'])
    .split('\n')
    .filter((s) => s !== '')
/** The commits a bundle needs the repo to hold: its header's `-` lines. */
const needs = (path: string) =>
  present(readFileSync(path, 'latin1').split('\n\n')[0])
    .split('\n')
    .filter((line) => line.startsWith('-'))
const asked = () => [...vi.mocked(downloadByReading).mock.calls.flat(), ...vi.mocked(askCloudForFile).mock.calls.flat()]

/** The computer `a`, with a version in September and another in October, each in its month's bundle; closed. */
async function twoMonths(): Promise<void> {
  const a = historyOf('a')
  a.recordAll(files('Ana'), 'aleph')
  a.bundle()
  await a.settled()
  clock = OCTOBER
  a.recordAll(files('Ana Silva'), 'aleph')
  a.close()
  expect(existsSync(bundleOf('2026-09')) && existsSync(bundleOf('2026-10'))).toBe(true)
}

describe('a month’s bundle whose bytes are online only', () => {
  it('is asked for at an open and never read, and this month’s is not written over until it is back', async () => {
    await twoMonths()
    const october = bundleOf('2026-10')
    makeDataless(october)
    const a = historyOf('a')
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.bundle()
    await a.settled()
    expect(downloadReads(october)).toBe(0)
    expect(isMadeDataless(october)).toBe(true)
    expect(asked()).toEqual([october])
    // Down again: this month's bundle takes the version it lacked.
    materialize(october)
    const before = readFileSync(october)
    a.bundle()
    await a.settled()
    expect(readFileSync(october).equals(before)).toBe(false)
    expect(needs(october)).toHaveLength(1)
  })

  it('is not written over at a quit either', async () => {
    await twoMonths()
    const october = bundleOf('2026-10')
    makeDataless(october)
    const a = historyOf('a')
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.close()
    expect(downloadReads(october)).toBe(0)
    expect(isMadeDataless(october)).toBe(true)
  })

  it('is not written over when it went online only since this session wrote it', async () => {
    await twoMonths()
    const october = bundleOf('2026-10')
    const a = historyOf('a')
    makeDataless(october)
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.bundle()
    await a.settled()
    expect(downloadReads(october)).toBe(0)
    expect(isMadeDataless(october)).toBe(true)
  })

  it('holds this month’s back while it is an earlier month’s that was never read in, so no version goes in twice', async () => {
    await twoMonths()
    const [september, october] = [bundleOf('2026-09'), bundleOf('2026-10')]
    makeDataless(september)
    const before = readFileSync(october)
    const a = historyOf('a')
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.bundle()
    await a.settled()
    expect(downloadReads(september)).toBe(0)
    expect(asked()).toContain(september)
    expect(readFileSync(october).equals(before)).toBe(true)
    materialize(september)
    a.bundle()
    await a.settled()
    expect(readFileSync(october).equals(before)).toBe(false)
    // What it needs is September's last version: it repeats none.
    expect(needs(october)).toHaveLength(1)
  })

  it('is spared when it is an earlier month’s this session read in: this month’s goes on without it', async () => {
    await twoMonths()
    const [september, october] = [bundleOf('2026-09'), bundleOf('2026-10')]
    const a = historyOf('a')
    evict(september)
    const before = readFileSync(october)
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.bundle()
    await a.settled()
    expect(asked()).toEqual([])
    expect(readFileSync(october).equals(before)).toBe(false)
    expect(needs(october)).toHaveLength(1)
    download(september)
  })
})

describe('a month’s bundle under a sync service’s placeholder', () => {
  it.each(['iCloud', 'Nextcloud'] as const)('has none written beside it while %s keeps this month’s', async (service) => {
    await twoMonths()
    const october = bundleOf('2026-10')
    evict(october, service)
    const a = historyOf('a')
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.bundle()
    await a.settled()
    a.close()
    expect(existsSync(october)).toBe(false)
    expect(existsSync(placeholderOf(october, service))).toBe(true)
    expect(asked()).toEqual(service === 'iCloud' ? [october] : [])
    download(october)
    const again = historyOf('a')
    const before = readFileSync(october)
    again.bundle()
    await again.settled()
    expect(readFileSync(october).equals(before)).toBe(false)
  })

  it('holds nothing back while a service Aleph can’t ask keeps an earlier month’s: this month’s is written as before', async () => {
    await twoMonths()
    const [september, october] = [bundleOf('2026-09'), bundleOf('2026-10')]
    evict(september, 'Nextcloud')
    const before = readFileSync(october)
    const a = historyOf('a')
    a.recordAll(files('Ana Silva Dias'), 'aleph')
    a.bundle()
    await a.settled()
    expect(readFileSync(october).equals(before)).toBe(false)
    expect(existsSync(september)).toBe(false)
    download(september)
  })
})

describe('a computer with no version of its own, in a folder whose bundles are online only', () => {
  it('starts no history of its own: its first version follows the folder’s last, once every bundle is down', async () => {
    await twoMonths()
    const [september, october] = [bundleOf('2026-09'), bundleOf('2026-10')]
    makeDataless(september)
    evict(october)
    const b = historyOf('b')
    b.recordAll(files('Ana Silva Dias'), 'aleph')
    await b.settled()
    expect(subjects(join(root, 'b'))).toEqual([])
    expect(downloadReads(september)).toBe(0)
    // Nothing has come: nothing more to do, and no git runs to find that out.
    expect(b.arrived()).toBe(false)
    materialize(september)
    b.arrived()
    await b.settled()
    expect(subjects(join(root, 'b'))).toEqual([])
    download(october)
    // It says a version was given up, which the session asks for again.
    expect(b.arrived()).toBe(true)
    b.recordAll(files('Ana Silva Dias'), 'aleph')
    await b.settled()
    expect(subjects(join(root, 'b'))).toEqual(['History starts', '1 node changed', '1 node changed'])
    expect(gitOf(join(root, 'b')).runSync(['for-each-ref', 'refs/kept/'])).toBe('')
  })

  it('answers with no version, and no failure, when a node’s are asked for meanwhile', async () => {
    await twoMonths()
    makeDataless(bundleOf('2026-09'))
    const b = historyOf('b')
    expect(await b.versionsOf(ANA)).toEqual([])
    materialize(bundleOf('2026-09'))
    b.arrived()
    await b.settled()
    expect((await b.versionsOf(ANA)).map((v) => v.blocks === null)).toEqual([false, true])
  })

  it('starts one at once where a service Aleph can’t ask keeps them: they may never come', async () => {
    await twoMonths()
    for (const month of ['2026-09', '2026-10']) evict(bundleOf(month), 'Nextcloud')
    const b = historyOf('b')
    b.recordAll(files('Ana Silva Dias'), 'aleph')
    await b.settled()
    expect(subjects(join(root, 'b'))).toEqual(['History starts'])
    for (const month of ['2026-09', '2026-10']) download(bundleOf(month))
  })

  it('a session keeps its version once the bundles are down, with nobody asking', { timeout: 40_000 }, async () => {
    writeFolderText(folder, text('Ana'))
    await twoMonths()
    // Another computer's folder, brought here by a sync service with its bundles online only.
    const here = join(root, 'here')
    cpSync(folder, here, { recursive: true })
    const bundles = ['2026-09', '2026-10'].map((month) => join(historyBundleDir(here), `${month}.bundle`))
    for (const bundle of bundles) makeDataless(bundle)
    const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, undefined, undefined, GIT)
    s.open({ path: join(here, 'home.org'), dir: here, status: 'ready' })
    session = s
    await waitUntil(() => s.getCtx() !== null)
    const dir = join(root, 'app', 'workspaces', workspaceKey(here))
    await present(present(s.getCtx()).history).settled()
    expect(subjects(dir)).toEqual([])
    expect(bundles.map(downloadReads)).toEqual([0, 0])
    for (const bundle of bundles) materialize(bundle)
    await waitUntil(() => subjects(dir).length === 3, 15_000, 250)
    expect(subjects(dir)[0]).toBe('History starts')
  })
})

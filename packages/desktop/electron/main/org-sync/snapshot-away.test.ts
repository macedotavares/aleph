// The phone's snapshot and its stopped marker while a sync service keeps them online only
// (macedotavares/aleph-backlog#1421, docs/plans/files-kept-online-only.md). Both are derived, so one kept online only
// reads as none, with no read that would download it, and a new one goes over a file that holds no bytes here. A
// placeholder is another file standing in its place, so nothing is written beside it: the file is asked for, and the
// snapshot follows once it is back.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { hostTimeZone, present, type GraphSnapshot, type SnapshotStopped } from '@aleph/shared'
import { openWorkspaceIndex } from '../open-workspace.js'
import { readOrgFileState } from '../org-file-state.js'
import { loadWorkspace } from './load.js'
import { SnapshotWriter, writeSnapshotStopped } from './snapshot.js'
import { snapshotsHere } from './snapshot-builds.js'
import { writeFolderText } from './test-support.js'
import { download, evict, placeholderOf } from '../../../test-support/icloud-placeholders.js'
import { downloadReads, evictBytes, forgetDataless, isMadeDataless, makeDataless } from '../../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from '../platform.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => (await import('../../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('node:fs/promises', async (original) =>
  (await import('../../../test-support/dataless-files.js')).withDatalessPromises(await original<typeof import('node:fs/promises')>()),
)
// No test can reach a sync service: a case brings the file back itself.
vi.mock('../platform.js', async (original) => ({
  ...(await original<typeof import('../platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A made-up note\n${drawer('ad000000-0000-4000-a000-000000000001')}`

let root: string
let folder: string
let file: string
let marker: string
let db: Database
let writer: SnapshotWriter | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-snapshot-away-'))
  folder = join(root, 'workspace')
  mkdirSync(folder)
  writeFolderText(folder, ORG)
  mkdirSync(join(folder, '.aleph'), { recursive: true })
  file = join(folder, '.aleph', 'snapshot.json')
  marker = join(folder, '.aleph', 'snapshot-stopped.json')
  const opened = openWorkspaceIndex(join(root, 'index'), folder, {
    load: (d, content, trash) => {
      loadWorkspace(d, content, { trash })
    },
    loadVersion: 'load:1',
    zone: hostTimeZone(),
  })
  if (!opened.ok) throw opened.error
  db = opened.db
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
})

afterEach(() => {
  writer?.close()
  writer = null
  vi.useRealTimers()
  db.close()
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** A session's snapshots over the folder, as an open makes them. */
function snapshots(): SnapshotWriter {
  writer?.close()
  writer = new SnapshotWriter({
    folder,
    ctx: () => ({ db, requestOrgSync: () => {} }),
    builds: () => snapshotsHere(folder, () => db),
    pending: () => false,
    web: () => ({}),
  })
  return writer
}
/** `ms` of the session's timers, and the turns of the event loop a build takes. */
async function after(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
  for (let n = 0; n < 20; n++) await new Promise<void>((resolve) => setImmediate(resolve))
}
/** The snapshot written as a session's first save writes it, its session gone. */
async function written(): Promise<string> {
  const s = snapshots()
  s.saved()
  await after(10_000)
  s.close()
  return readFileSync(file, 'utf8')
}

describe('the snapshot kept online only', () => {
  it('reads as none at an open and at a quit, with no download, and the next one goes over it', async () => {
    await written()
    makeDataless(file)
    const s = snapshots()
    await s.opened()
    expect(downloadReads(file)).toBe(0)
    // Due since the open read none, and written at the quit.
    s.flush()
    expect(downloadReads(file)).toBe(0)
    expect((JSON.parse(readFileSync(file, 'utf8')) as GraphSnapshot).version).toBeGreaterThan(0)
  })

  it('is not read again at a quit for its results, when it went online only since the open', async () => {
    await written()
    const s = snapshots()
    await s.opened()
    makeDataless(file)
    s.saved()
    s.flush()
    expect(downloadReads(file)).toBe(0)
  })

  it.each(['iCloud', 'Nextcloud'] as const)('is written neither beside %s’s placeholder nor over it, and follows once it is back', async (service) => {
    const before = await written()
    evict(file, service)
    const s = snapshots()
    await s.opened()
    // Its quiet, its longest wait, and a quit.
    await after(10_000)
    await after(120_000)
    expect(existsSync(file)).toBe(false)
    expect(existsSync(placeholderOf(file, service))).toBe(true)
    expect(vi.mocked(askCloudForFile).mock.calls.flat().includes(file)).toBe(service === 'iCloud')
    download(file)
    expect(readFileSync(file, 'utf8')).toBe(before)
    await after(10_000)
    expect(readFileSync(file, 'utf8')).not.toBe(before)
    evict(file, service)
    s.saved()
    s.flush()
    expect(existsSync(file)).toBe(false)
    download(file)
  })
})

// The index records what the snapshot holds beside its size and time (macedotavares/aleph-backlog#1423), so an open
// knows whether it is the index's own without reading the largest file in `.aleph/`.
describe('the snapshot as recorded', () => {
  /** The snapshot at a time of whole seconds, which an evicted file keeps, and an open that recorded it so. */
  async function recorded(): Promise<void> {
    await written()
    utimesSync(file, new Date(Date.UTC(2026, 9, 7, 9)), new Date(Date.UTC(2026, 9, 7, 9)))
    const s = snapshots()
    await s.opened()
    s.close()
  }

  it('is not read at an open, online only or not, and is still the index’s own: none is written', async () => {
    await recorded()
    const before = statSync(file).mtimeMs
    evictBytes(file)
    const s = snapshots()
    await s.opened()
    await after(70_000)
    s.flush()
    await Promise.resolve()
    expect(downloadReads(file)).toBe(0)
    expect(downloadByReading).not.toHaveBeenCalled()
    expect(isMadeDataless(file)).toBe(true)
    expect(statSync(file).mtimeMs).toBe(before)
  })

  it('is recorded as it is written, so the first open after reads nothing', async () => {
    await written()
    const row = db.prepare("SELECT sha256, size, mtime_ms FROM aleph_file_state WHERE name = 'snapshot.json'").get() as {
      sha256: string
      size: number
      mtime_ms: number
    }
    const record = present(readOrgFileState(db)).sha256
    expect(row).toEqual({ sha256: `${record} ${record}`, size: statSync(file).size, mtime_ms: statSync(file).mtimeMs })
  })

  it('is read when another computer wrote it, and written again where it is of other files', async () => {
    await recorded()
    const snapshot = JSON.parse(readFileSync(file, 'utf8')) as GraphSnapshot
    writeFileSync(file, `${JSON.stringify({ ...snapshot, orgSha256: 'b'.repeat(64) })}\n`)
    const s = snapshots()
    await s.opened()
    await after(10_000)
    expect((JSON.parse(readFileSync(file, 'utf8')) as GraphSnapshot).orgSha256).toBe(present(readOrgFileState(db)).sha256)
  })

  it('is written again when the files moved past it, though it is as recorded', async () => {
    await recorded()
    const before = statSync(file).mtimeMs
    db.prepare('UPDATE org_file_state SET sha256 = ?').run('c'.repeat(64))
    const s = snapshots()
    await s.opened()
    await after(10_000)
    expect(statSync(file).mtimeMs).not.toBe(before)
  })
})

describe('the stopped marker kept online only', () => {
  const stopped = { blocks: 20, limit: 10 }

  it('is not read to see whether it says the same: a new one goes over it', () => {
    writeSnapshotStopped(folder, stopped)
    makeDataless(marker)
    writeSnapshotStopped(folder, stopped, 7)
    expect(downloadReads(marker)).toBe(0)
    expect((JSON.parse(readFileSync(marker, 'utf8')) as SnapshotStopped).writtenAt).toBe(7)
  })

  it('is not written beside its placeholder, and is asked for', async () => {
    writeSnapshotStopped(folder, stopped)
    evict(marker)
    writeSnapshotStopped(folder, stopped)
    expect(existsSync(marker)).toBe(false)
    await Promise.resolve()
    expect(askCloudForFile).toHaveBeenCalledExactlyOnceWith(marker)
    download(marker)
  })

  it('goes with its placeholder once a snapshot is written, so none comes back beside a fresh snapshot', async () => {
    writeFileSync(marker, '{}')
    evict(marker, 'Nextcloud')
    await written()
    expect(existsSync(file)).toBe(true)
    expect(existsSync(placeholderOf(marker, 'Nextcloud'))).toBe(false)
  })
})

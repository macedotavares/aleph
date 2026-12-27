// A file kept online only is taken as soon as its download ends (macedotavares/aleph-backlog#1421,
// docs/plans/files-kept-online-only.md): the session looks at its folder then, with no wait for the 5 s poll. The
// folder's watch is refused here, so the look alone can bring the file in, and the download ends when a case says so.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { present } from '@aleph/shared'
import { writeFolderText } from './org-sync/test-support.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { sleep, waitUntil } from '../../test-support/session-waits.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../test-support/dataless-files.js'
import { downloadByReading, isOnlineOnly } from './platform.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => ({
  ...(await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()),
  watch: () => {
    throw new Error('no watch in this test')
  },
}))
const downloads = vi.hoisted(() => ({ listeners: new Set<() => void>() }))
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
  onDownloaded: (listener: () => void) => {
    downloads.listeners.add(listener)
    return () => downloads.listeners.delete(listener)
  },
}))

const PAGE = 'ab000000-0000-4000-a000-000000000001'
const MONTH = 'library/2026-10.org'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A page of October\n${drawer(PAGE)}`

let root: string
let folder: string
let month: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-fetched-files-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  month = join(folder, MONTH)
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
})

afterEach(() => {
  session?.close()
  session = null
  forgetDataless()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const content = (s: WorkspaceSession) => present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(PAGE) as string

it('a page another computer edited shows as soon as its file is down, with no wait for the poll', { timeout: 30_000 }, async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' })
  session = s
  await waitUntil(() => s.getCtx() !== null)
  makeDataless(month, readFileSync(month, 'utf8').replace('A page of October', 'A page, edited on another computer'))
  // The poll meets it, and has it downloaded.
  await waitUntil(() => vi.mocked(downloadByReading).mock.calls.flat().includes(month), 8000)
  await sleep(500)
  expect(content(s)).toBe('A page of October')
  expect(downloadReads(month)).toBe(0)
  materialize(month)
  const down = performance.now()
  for (const listener of [...downloads.listeners]) listener()
  await waitUntil(() => content(s) === 'A page, edited on another computer', 8000)
  expect(performance.now() - down).toBeLessThan(2500)
  // Closed, it listens to nothing.
  s.close()
  session = null
  expect(downloads.listeners.size).toBe(0)
})

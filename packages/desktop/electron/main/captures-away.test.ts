// A phone's capture, and a sync service's copy of a workspace file, while their bytes are online only
// (macedotavares/aleph-backlog#1421, docs/plans/files-kept-online-only.md). Neither is read, since a read downloads the
// bytes and holds its thread meanwhile: each is asked for and taken at a later look. A capture that has not arrived
// yet is under a placeholder whose name is no capture's, so it is asked for by the name it stands for.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { PHONE_CAPTURES_DIR, present, type PhoneCapture } from '@aleph/shared'
import { writeFolderText } from './org-sync/test-support.js'
import { asWindow } from './ipc/graph-changed.js'
import { updateBlock } from './services/block-edits.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { sleep, waitUntil, watchArmed } from '../../test-support/session-waits.js'
import { download, evict, placeholderOf } from '../../test-support/icloud-placeholders.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from './platform.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
vi.mock('node:fs/promises', async (original) =>
  (await import('../../test-support/dataless-files.js')).withDatalessPromises(await original<typeof import('node:fs/promises')>()),
)
// No test can reach a sync service: a case brings the file back itself.
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const NOTE = 'ae000000-0000-4000-a000-000000000001'
const CAPTURE = 'cafe0000-0000-4000-a000-0000000000e1'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A made-up note\n${drawer(NOTE)}`

let root: string
let folder: string
let home: string
let session: WorkspaceSession | null = null
/** The files left out of the graph the window was told of. */
let told: string[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-captures-away-'))
  folder = join(root, 'workspace')
  home = join(folder, 'home.org')
  mkdirSync(join(folder, PHONE_CAPTURES_DIR), { recursive: true })
  writeFolderText(folder, ORG)
  told = []
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  session?.close()
  session = null
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

async function started(): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, undefined, undefined, null, undefined, undefined, (paths) => {
    told.push(...paths)
    return true
  })
  s.open({ path: home, dir: folder, status: 'ready' })
  session = s
  await watchArmed(folder)
  return s
}
const contentOf = (s: WorkspaceSession, id: string) =>
  present(s.getCtx()).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

describe('a phone’s capture kept online only', () => {
  const file = () => join(folder, PHONE_CAPTURES_DIR, `${CAPTURE}.json`)
  function captured(): string {
    const capture: PhoneCapture = {
      version: 1,
      day: '2026-10-20',
      draft: { id: CAPTURE, content: 'Captured on a made-up train', note: '', tags: [], task: null, createdAt: new Date(2026, 9, 20, 8, 10).getTime() },
    }
    return JSON.stringify(capture)
  }

  it('is asked for and left unread, with no word that it can’t be read, and files once its bytes are down', { timeout: 40_000 }, async () => {
    const error = vi.spyOn(console, 'error')
    writeFileSync(file(), captured())
    makeDataless(file())
    const s = await started()
    await waitUntil(() => vi.mocked(downloadByReading).mock.calls.flat().includes(file()), 8000)
    // Past two polls.
    await sleep(11_000)
    expect(downloadReads(file())).toBe(0)
    expect(contentOf(s, CAPTURE)).toBeUndefined()
    expect(error.mock.calls.filter((call) => String(call[0]).startsWith('[captures]'))).toEqual([])
    materialize(file())
    await waitUntil(() => contentOf(s, CAPTURE) === 'Captured on a made-up train', 8000)
    await waitUntil(() => !existsSync(file()), 8000)
  })

  it('is asked for by its own name under iCloud’s placeholder, and files once it is down', { timeout: 30_000 }, async () => {
    writeFileSync(file(), captured())
    evict(file())
    const s = await started()
    await waitUntil(() => vi.mocked(askCloudForFile).mock.calls.flat().includes(file()), 8000)
    expect(existsSync(placeholderOf(file()))).toBe(true)
    expect(contentOf(s, CAPTURE)).toBeUndefined()
    download(file())
    await waitUntil(() => contentOf(s, CAPTURE) === 'Captured on a made-up train', 8000)
  })
})

describe('a sync service’s copy of a workspace file, kept online only', () => {
  it('is skipped until its bytes are down: no read, nobody told, and then taken for what it is', { timeout: 60_000 }, async () => {
    const s = await started()
    asWindow(1, () => updateBlock(present(s.getCtx()), NOTE, 'Typed here', null))
    await waitUntil(() => readFileSync(home, 'utf8').includes('Typed here'), 8000)
    const copy = join(folder, 'home 2.org')
    // Another computer's version, in a copy beside home.org that this one never wrote.
    makeDataless(copy, readFileSync(home, 'utf8').replace('Typed here', 'Typed on a made-up other computer'))
    await waitUntil(() => vi.mocked(downloadByReading).mock.calls.flat().includes(copy), 8000)
    await sleep(6000)
    expect(downloadReads(copy)).toBe(0)
    expect(told).toEqual([])
    materialize(copy)
    // Its rows are no log's, so the window is told of it, as of any file left out.
    await waitUntil(() => told.includes('home 2.org'), 8000)
    expect(existsSync(copy)).toBe(true)
  })
})

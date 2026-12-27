// The note of a rename's catch-up while a sync service keeps it online only (macedotavares/aleph-backlog#1421,
// docs/plans/files-kept-online-only.md): it is away, never "no note". Read as none, a rebuild takes the old name in a
// holder's file for a label of the user's own, and the session writes another note over it or beside its placeholder.
// So a rebuild waits for it, and refuses with its code once the wait is out; the session leaves it alone, asks for
// it, and brings it up to date once it is back.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, PROPERTIES_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { loadWorkspace } from './org-sync/load.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { openWorkspaceIndex, type OpenOptions } from './open-workspace.js'
import { openWhenHere } from './when-here.js'
import { LABELS_NOTE_FILE, parseLabelsNote, renderLabelsNote, writeLabelsNote } from './labels-note.js'
import { updateBlock } from './services/block-edits.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { holderLabels } from '../../test-support/org-text.js'
import { download, evict, placeholderOf, type PlaceholderService } from '../../test-support/icloud-placeholders.js'
import { downloadReads, forgetDataless, isMadeDataless, makeDataless, materialize } from '../../test-support/dataless-files.js'
import { askCloudForFile, downloadByReading, isOnlineOnly } from './platform.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))
vi.mock('node:fs', async (original) => (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()))
// No test can reach a sync service: a case brings the note back itself.
vi.mock('./platform.js', async (original) => ({
  ...(await original<typeof import('./platform.js')>()),
  askCloudForFile: vi.fn(),
  isOnlineOnly: vi.fn(),
  downloadByReading: vi.fn(),
}))

const NODE = 'ac100000-0000-4000-a000-000000000001'
const HOLDER = 'ac200000-0000-4000-a000-000000000002'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-29 Tue 09:00]\n${extra}:END:\n`
/** A node named New, and a holder whose line still reads the name it had. */
const ORG =
  `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** New\n${drawer(NODE)}*** A made-up task\n${drawer(HOLDER, `:fase: [[id:${NODE}][Old]]\n`)}` +
  `** Properties\n${drawer(PROPERTIES_BLOCK_ID)}*** fase\n${drawer('ac300000-0000-4000-a000-000000000003', ':TYPE: free\n')}`
const NOTE_TEXT = renderLabelsNote(new Map([[NODE, { name: 'New', was: ['Old'] }]]))

/** How the note is away: under a service's placeholder, or as macOS 14 leaves a file. */
const FORMS: ReadonlyArray<readonly [name: string, code: string, service: PlaceholderService | null]> = [
  ['by iCloud on macOS 14', 'ONLINE_ONLY', null],
  ['by iCloud on macOS 13', 'CLOUD_ONLY', 'iCloud'],
  ['by Nextcloud', 'NEXTCLOUD_ONLY', 'Nextcloud'],
]

let root: string
let folder: string
let note: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-labels-note-away-'))
  folder = join(root, 'workspace')
  note = join(folder, '.aleph', LABELS_NOTE_FILE)
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  forgetDataless()
  vi.mocked(askCloudForFile).mockReset()
  vi.mocked(isOnlineOnly).mockReset()
  vi.mocked(downloadByReading).mockReset()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** The note as the service keeps it online only, and what brings it back. */
function takeAway(service: PlaceholderService | null): () => void {
  if (service === null) {
    makeDataless(note)
    return () => {
      materialize(note)
    }
  }
  evict(note, service)
  return () => {
    download(note)
  }
}

/** The note stands as it was left: nothing read it, wrote over it or wrote beside its placeholder. */
function untouched(service: PlaceholderService | null): void {
  if (service === null) {
    expect(isMadeDataless(note)).toBe(true)
    expect(downloadReads(note)).toBe(0)
  } else {
    expect(existsSync(note)).toBe(false)
    expect(existsSync(placeholderOf(note, service))).toBe(true)
  }
}

describe('a rebuild while the note is away', () => {
  const opened = (extra: Partial<OpenOptions> = {}) =>
    openWorkspaceIndex(join(root, 'index'), folder, {
      load: (db, content, trash, behind) => {
        loadWorkspace(db, content, { trash, behind })
      },
      loadVersion: 'load:1',
      zone: hostTimeZone(),
      ...extra,
    })
  const labels = () => holderLabels(readFolderText(folder), 'fase', NODE)

  it.each(FORMS)('refuses with the note’s code when it is kept online only %s, and reads it once it is back', (_by, code, service) => {
    writeLabelsNote(folder, NOTE_TEXT)
    const back = takeAway(service)
    const recorded = vi.fn()
    const refused = opened({ history: { record: vi.fn(), recordAll: recorded, catchUp: vi.fn() } })
    expect(refused).toMatchObject({ ok: false, error: { code, key: `.aleph/${LABELS_NOTE_FILE}` } })
    untouched(service)
    expect(recorded).not.toHaveBeenCalled()
    expect(labels()).toEqual(['Old'])
    back()
    const after = opened()
    if (!after.ok) throw after.error
    // The label follows its node, as with a note that never left.
    expect(after.db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().all(NODE)).toEqual([''])
    after.db.close()
    expect(labels()).toEqual(['New'])
  })

  it('leaves the index it was to replace as it stands', () => {
    const first = opened()
    if (!first.ok) throw first.error
    first.db.close()
    writeLabelsNote(folder, NOTE_TEXT)
    makeDataless(note)
    expect(opened({ rebuild: true }).ok).toBe(false)
    const kept = opened()
    if (!kept.ok) throw kept.error
    expect(kept.path).toBe('kept')
    kept.db.close()
  })

  it.each(FORMS.slice(0, 2))('waits for a note kept online only %s, and goes on once it is down', async (_by, _code, service) => {
    writeLabelsNote(folder, NOTE_TEXT)
    const back = takeAway(service)
    vi.mocked(downloadByReading).mockImplementation(back)
    vi.mocked(askCloudForFile).mockImplementation(back)
    const after = await openWhenHere(folder, opened, 10_000)
    if (!after.ok) throw after.error
    after.db.close()
    expect(downloadReads(note)).toBe(0)
    expect(labels()).toEqual(['New'])
  })
})

describe('a session while the note is away', () => {
  function start(): WorkspaceSession {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 8, 9, 0, 5))
    const s = createWorkspaceSession(join(root, 'app'), 'build-1')
    s.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' })
    session = s
    return s
  }

  // The holder's line reads the node's name, so a rename leaves it behind until its file is written.
  beforeEach(() => {
    writeFolderText(folder, ORG.replace('[Old]]', '[New]]'))
  })

  it.each(FORMS)('writes no note over or beside one kept online only %s, and brings it up to date once it is back', async (_by, _code, service) => {
    const s = start()
    await vi.advanceTimersByTimeAsync(70_000)
    // A note another computer left, of a rename its catch-up never ended.
    writeLabelsNote(folder, NOTE_TEXT)
    const back = takeAway(service)
    updateBlock(present(s.getCtx()), NODE, 'Newer', null)
    // The save, the holders' steps and the polls after them: the note stands at every moment of it.
    for (let n = 0; n < 200; n++) {
      await vi.advanceTimersByTimeAsync(100)
      untouched(service)
    }
    back()
    expect(parseLabelsNote(readFileSync(note, 'utf8')).get(NODE)?.name).toBe('New')
    // Every holder is written by now, so the note goes.
    await vi.advanceTimersByTimeAsync(6_000)
    expect(existsSync(note)).toBe(false)
    expect(holderLabels(readFolderText(folder), 'fase', NODE)).toEqual(['Newer'])
  })
})

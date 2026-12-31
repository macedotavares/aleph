// The backlog script racing a save of Aleph's (backlog #2324): the script writes each file with the written mark of
// the version it read (#1845), so a running Aleph, having written since, reads the write as an edit begun on that
// older version and merges it with that version as the base (#1855, docs/plans/outside-edit-merge.md). The rows
// Aleph wrote between the script's read and its write stay. Every folder here is a temporary one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type WorkspaceReload } from '@aleph/shared'
import { splitWrittenMark } from '@aleph/org'
import { blobId, readOrgFileRecords } from '../electron/main/org-file-state.js'
import { serializeWorkspace } from '../electron/main/org-sync/sync.js'
import { readFolderText, writeFolderText } from '../electron/main/org-sync/test-support.js'
import { createBlock, updateBlock } from '../electron/main/services/block-edits.js'
import { createWorkspaceSession, type WorkspaceSession } from '../electron/main/workspace-session.js'
import { GIT, waitUntil as until, watchArmed } from '../test-support/session-waits.js'
import { readFiles, writeFiles } from '../electron/main/outside-write.js'
import { applyOps } from './backlog.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const HOME = '00000000-0000-0000-0000-000000000008'
const FILMS = 'f2000000-0000-4000-a000-000000000001'
const GROCERIES = 'f2000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Films to watch
${drawer(FILMS)}*** Groceries
${drawer(GROCERIES)}`

let root: string
let folder: string
let org: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-backlog-race-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
})

afterEach(() => {
  session?.close()
  session = null
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
const file = () => readFileSync(org, 'utf8')

/** Waits for Aleph's save holding `words`, its mark naming its text and the save's record of it landed. */
async function writtenWith(s: WorkspaceSession, words: string): Promise<void> {
  await until(() => {
    const { body, mark } = splitWrittenMark(file())
    return body.includes(words) && mark === blobId(body) && readOrgFileRecords(ctxOf(s).db).get('home.org')?.blob === mark
  }, 5000)
}

describe('the backlog script racing a save of Aleph’s', () => {
  it('keeps the row Aleph wrote between the script’s read and its write, and lands the script’s change', async () => {
    const heard: WorkspaceReload[] = []
    const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, (r) => heard.push(r), undefined, GIT)
    session = s
    s.open({ path: org, dir: folder, status: 'ready' })
    await watchArmed(folder)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    await writtenWith(s, 'Films to watch this winter')
    present(ctxOf(s).cutVersion)()
    await present(ctxOf(s).history).settled()

    const before = readFiles(folder)
    const { files } = applyOps(before, [{ op: 'text', id: GROCERIES, text: 'Groceries for the week' }])

    createBlock(ctxOf(s), 'Bread from the corner shop', null, HOME, 'zx')
    await writtenWith(s, 'Bread from the corner shop')

    writeFiles(folder, before, files)
    await until(() => heard.length > 0, 5000)

    // The file holds what the index holds, once Aleph's save after the reload has landed.
    await until(() => serializeWorkspace(ctxOf(s).db) === readFolderText(folder), 5000)
    expect(file()).toContain('Bread from the corner shop')
    expect(file()).toContain('Groceries for the week')
    expect(heard[0]).toMatchObject({ conflicts: 0, baseMissing: false })
  }, 20_000)
})

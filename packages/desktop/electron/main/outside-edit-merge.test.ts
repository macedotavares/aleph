// An edit made outside Aleph on an older version of a file (backlog #1855, docs/plans/outside-edit-merge.md): an
// editor saves a buffer opened on a version Aleph wrote before its last write, its written mark still naming that
// version. The reload merges three ways, base the version the edit started from, read from History, so the rows
// Aleph added since stay and the editor's change lands. With no base History holds, nothing is removed and the
// toast says why. Each case ends with the file holding what the index holds.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present, type WorkspaceReload } from '@aleph/shared'
import { splitWrittenMark } from '@aleph/org'
import { blobId, readOrgFileRecords } from './org-file-state.js'
import { serializeWorkspace } from './org-sync/sync.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { trashBlock } from './services/trash.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { GIT, sleep, waitUntil as until, watchArmed } from '../../test-support/session-waits.js'
import { savedFromOlder } from '../../test-support/older-edit.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const HOME = '00000000-0000-0000-0000-000000000008'
const FILMS = 'f1000000-0000-4000-a000-000000000001'
const GROCERIES = 'f1000000-0000-4000-a000-000000000002'
const MILK = 'f1000000-0000-4000-a000-000000000003'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
// home.org holds Home's rows at its first level, so the editor's changes below write `* Groceries`.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** Films to watch
${drawer(FILMS)}*** Groceries
${drawer(GROCERIES)}**** Milk
${drawer(MILK)}`

let root: string
let folder: string
let org: string
let session: WorkspaceSession | null = null
let heard: WorkspaceReload[] = []
let logged: string[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-outside-merge-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
  heard = []
  logged = []
  const log = console.log.bind(console)
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logged.push(args.map(String).join(' '))
    log(...args)
  })
})

afterEach(() => {
  session?.close()
  session = null
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** A session on the folder, with History when `git` is the bundled git, its watch armed. */
async function started(git: string | null, app = join(root, 'app')): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(app, 'build-1', undefined, (r) => heard.push(r), undefined, git)
  s.open({ path: org, dir: folder, status: 'ready' })
  session = s
  await watchArmed(folder)
  return s
}

const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
const contentOf = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
/** The text of every row in no trash, sorted. */
const liveRows = (s: WorkspaceSession) =>
  (ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id NOT IN (SELECT block_id FROM trash)').pluck().all() as string[]).sort()
const file = () => readFileSync(org, 'utf8')
/** The file as Aleph wrote it, its mark naming its text, once the save's record of it has landed too. */
async function writtenWith(s: WorkspaceSession, words: string): Promise<string> {
  const landed = () => {
    const { body, mark } = splitWrittenMark(file())
    return body.includes(words) && mark === blobId(body) && readOrgFileRecords(ctxOf(s).db).get('home.org')?.blob === mark
  }
  await until(landed, 5000)
  return file()
}
/** History's version of what the saves wrote so far, committed. */
async function cut(s: WorkspaceSession): Promise<void> {
  present(ctxOf(s).cutVersion)()
  await present(ctxOf(s).history).settled()
}
/** Two rows typed in Aleph under Home, written. */
async function twoRowsAdded(s: WorkspaceSession): Promise<void> {
  createBlock(ctxOf(s), 'Ada Lind’s new film', null, HOME, 'zx')
  createBlock(ctxOf(s), 'Bread from the corner shop', null, HOME, 'zy')
  await writtenWith(s, 'Bread from the corner shop')
}
/** The file holds what the index holds, once Aleph's save after the reload has landed. */
async function inStep(s: WorkspaceSession): Promise<void> {
  await until(() => serializeWorkspace(ctxOf(s).db) === readFolderText(folder), 5000)
}
const olderVersionLines = () => logged.filter((line) => line.includes('edited outside Aleph on'))

describe('an edit made outside Aleph on an older version', () => {
  it('a. keeps the rows Aleph added since, and takes the editor’s change, with History holding the version', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await cut(s)
    await twoRowsAdded(s)
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace('* Groceries\n', '* Groceries for the week\n')),
    )
    await until(() => heard.length > 0, 5000)
    expect(liveRows(s)).toEqual(
      expect.arrayContaining(['Ada Lind’s new film', 'Bread from the corner shop', 'Groceries for the week', 'Films to watch this winter']),
    )
    expect(heard[0]).toMatchObject({ conflicts: 0, baseMissing: false })
    await inStep(s)
    expect(file()).toContain('Bread from the corner shop')
    expect(file()).toContain('Groceries for the week')
    expect(olderVersionLines()).toEqual([expect.stringContaining('home.org was edited outside Aleph on an older version; merged with what Aleph wrote since')])
  }, 20_000)

  it('b. removes nothing with no History, and says the version was missing', async () => {
    const s = await started(null)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await twoRowsAdded(s)
    // The editor deletes Milk and retypes Groceries on its older copy.
    writeFileSync(
      org,
      savedFromOlder(older, (body) =>
        body.replace(/^\*\* Milk\n:PROPERTIES:\n(?::[^\n]*\n)*?:END:\n/mu, '').replace('* Groceries\n', '* Groceries for the week\n'),
      ),
    )
    await until(() => heard.length > 0, 5000)
    expect(liveRows(s)).toEqual(expect.arrayContaining(['Ada Lind’s new film', 'Bread from the corner shop', 'Milk', 'Groceries', 'Groceries for the week']))
    // With no base, a row whose text differs keeps Aleph's text, the file's beside it as a copy.
    expect(heard[0]).toMatchObject({ conflicts: 1, baseMissing: true })
    await inStep(s)
    expect(file()).toContain('Milk')
    expect(olderVersionLines()).toEqual([
      expect.stringContaining("home.org was edited outside Aleph on a version History doesn't hold; merged with nothing removed"),
    ])
  }, 20_000)

  it('c. reads an editor’s second save from its buffer against its first, once Aleph has written since', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const first = await writtenWith(s, 'Films to watch this winter')
    const buffer = savedFromOlder(first, (body) => body.replace('* Groceries\n', '* Groceries for the week\n'))
    writeFileSync(org, buffer)
    await until(() => heard.length > 0, 5000)
    expect(contentOf(s, GROCERIES)).toBe('Groceries for the week')
    await sleep(1500)
    createBlock(ctxOf(s), 'Ada Lind’s new film', null, HOME, 'zx')
    await writtenWith(s, 'Ada Lind’s new film')
    // Typed on in the same buffer, and saved again with the mark it read.
    writeFileSync(org, buffer.replace('* Groceries for the week\n', '* Groceries for the week, and the weekend\n'))
    await until(() => heard.length > 1, 5000)
    expect(contentOf(s, GROCERIES)).toBe('Groceries for the week, and the weekend')
    expect(liveRows(s)).toContain('Ada Lind’s new film')
    expect(heard[1]).toMatchObject({ conflicts: 0, baseMissing: false })
    await inStep(s)
    expect(file()).toContain('Ada Lind’s new film')
  }, 20_000)

  it('d. reads an editor saving twice from one buffer as two edits, with Aleph writing nothing between', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const first = await writtenWith(s, 'Films to watch this winter')
    const buffer = savedFromOlder(first, (body) => body.replace('* Groceries\n', '* Groceries for the week\n'))
    writeFileSync(org, buffer)
    await until(() => heard.length > 0, 5000)
    await sleep(1500)
    writeFileSync(org, buffer.replace('* Groceries for the week\n', '* Groceries for the week, and the weekend\n'))
    await until(() => heard.length > 1, 5000)
    expect(contentOf(s, GROCERIES)).toBe('Groceries for the week, and the weekend')
    expect(heard.map((r) => r.conflicts)).toEqual([0, 0])
    expect(olderVersionLines()).toEqual([])
    expect(logged.filter((line) => line.includes('merged with an'))).toEqual([])
    await inStep(s)
  }, 20_000)

  it('e. keeps Aleph’s text on a row both retyped, with the file’s beside it as a copy', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await cut(s)
    updateBlock(ctxOf(s), GROCERIES, 'Groceries, typed in Aleph', null)
    await twoRowsAdded(s)
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace('* Groceries\n', '* Groceries, typed in the editor\n')),
    )
    await until(() => heard.length > 0, 5000)
    expect(heard[0]).toMatchObject({ conflicts: 1, baseMissing: false })
    expect(contentOf(s, GROCERIES)).toBe('Groceries, typed in Aleph')
    expect(liveRows(s)).toEqual(expect.arrayContaining(['Groceries, typed in the editor', 'Ada Lind’s new film', 'Bread from the corner shop']))
    await inStep(s)
  }, 20_000)

  it('f. brings back whole a heading the editor deleted that Aleph added a row under', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await cut(s)
    createBlock(ctxOf(s), 'Oat milk', null, GROCERIES, 'zz')
    await writtenWith(s, 'Oat milk')
    // The editor deletes Groceries, with Milk under it.
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace(/^\* Groceries\n[\s\S]*$/mu, '')),
    )
    await until(() => heard.length > 0, 5000)
    expect(liveRows(s)).toEqual(expect.arrayContaining(['Groceries', 'Milk', 'Oat milk']))
    await inStep(s)
    expect(file()).toMatch(/^\* Groceries\n[\s\S]*^\*\* Milk\n[\s\S]*^\*\* Oat milk\n/mu)
  }, 20_000)

  it('g. leaves a row Aleph trashed since, that the editor retyped, in one place, as a fresh open of the folder finds it', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await cut(s)
    trashBlock(ctxOf(s), MILK)
    createBlock(ctxOf(s), 'Ada Lind’s new film', null, HOME, 'zx')
    await writtenWith(s, 'Ada Lind’s new film')
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace('** Milk\n', '** Milk, two bottles\n')),
    )
    await until(() => heard.length > 0, 5000)
    await inStep(s)
    const db = ctxOf(s).db
    const placed = db.prepare('SELECT COUNT(*) FROM placements WHERE block_id = ?').pluck().get(MILK) as number
    const trashed = db.prepare('SELECT COUNT(*) FROM trash WHERE block_id = ?').pluck().get(MILK) as number
    expect({ placed, trashed }).toEqual({ placed: 1, trashed: 0 })
    expect(contentOf(s, MILK)).toBe('Milk, two bottles')
    expect(liveRows(s)).toContain('Ada Lind’s new film')
    const rows = liveRows(s)
    s.close()
    session = null
    const fresh = await started(GIT, join(root, 'app-fresh'))
    expect(liveRows(fresh)).toEqual(rows)
  }, 20_000)

  it('h. merges at the next open an edit made on an older version while Aleph was closed', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await cut(s)
    await twoRowsAdded(s)
    s.close()
    session = null
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace('* Groceries\n', '* Groceries for the week\n')),
    )
    const again = await started(GIT)
    expect(liveRows(again)).toEqual(expect.arrayContaining(['Ada Lind’s new film', 'Bread from the corner shop', 'Groceries for the week']))
    await inStep(again)
    expect(file()).toContain('Bread from the corner shop')
    expect(file()).toContain('Groceries for the week')
    expect(olderVersionLines()).toEqual([
      expect.stringContaining('[startup] home.org was edited outside Aleph on an older version; merged with what Aleph wrote since'),
    ])
  }, 20_000)

  it('i. removes nothing at the next open with no History', async () => {
    const s = await started(null)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await twoRowsAdded(s)
    s.close()
    session = null
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace(/^\*\* Milk\n:PROPERTIES:\n(?::[^\n]*\n)*?:END:\n/mu, '')),
    )
    const again = await started(null)
    expect(liveRows(again)).toEqual(expect.arrayContaining(['Ada Lind’s new film', 'Bread from the corner shop', 'Milk']))
    await inStep(again)
    expect(file()).toContain('Milk')
    expect(olderVersionLines()).toEqual([
      expect.stringContaining("[startup] home.org was edited outside Aleph on a version History doesn't hold; merged with nothing removed"),
    ])
  }, 20_000)

  it('j. merges at the close an edit made on an older version, with an edit Aleph still holds unsaved', async () => {
    const s = await started(GIT)
    updateBlock(ctxOf(s), FILMS, 'Films to watch this winter', null)
    const older = await writtenWith(s, 'Films to watch this winter')
    await cut(s)
    await twoRowsAdded(s)
    // Typed in Aleph and not yet saved when the editor saves its older copy, and Aleph quits within the second.
    updateBlock(ctxOf(s), FILMS, 'Films to watch over the holidays', null)
    writeFileSync(
      org,
      savedFromOlder(older, (body) => body.replace('* Groceries\n', '* Groceries for the week\n')),
    )
    s.close()
    session = null
    const text = file()
    for (const row of ['Ada Lind’s new film', 'Bread from the corner shop', 'Films to watch over the holidays', 'Groceries for the week'])
      expect(text).toContain(row)
    expect(heard).toHaveLength(0)
  }, 20_000)
})

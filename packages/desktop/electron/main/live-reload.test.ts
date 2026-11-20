// Live reload (LR1, docs/plans/live-reload.md): an edit made to the org file
// outside Aleph while it runs reaches the index within a second, with no
// question. Nothing pending: the index reloads from the file in place.
// Aleph holding an unsaved edit: the two merge by heading. Aleph's own saves
// and the phone's snapshot reload nothing, and a file still being written
// waits. The launch cases are in open-workspace.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { WorkspaceReload } from '@aleph/shared'
import { readOrgFileState } from './org-file-state.js'
import { serializeWorkspace } from './org-sync/sync.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/blocks.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}`

let root: string
/** The workspace folder, and its home.org, where these rows live (EA12a). */
let folder: string
let org: string
let session: WorkspaceSession | null = null
let heard: WorkspaceReload[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-live-reload-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  folder = join(root, 'workspace')
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
  heard = []
})

afterEach(() => {
  session?.close()
  session = null
  rmSync(root, { recursive: true, force: true })
})

function start(): WorkspaceSession {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, r => heard.push(r))
  s.open({ path: org, dir: folder, status: 'ready' })
  session = s
  return s
}

/** Open, and let the watch start: macOS can drop an event that close to it. */
async function started(): Promise<WorkspaceSession> {
  const s = start()
  await sleep(250)
  return s
}

const ctxOf = (s: WorkspaceSession) => s.getCtx()!
const contentOf = (s: WorkspaceSession, id: string) =>
  ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined
const contentsOf = (s: WorkspaceSession) =>
  ctxOf(s).db.prepare('SELECT content FROM blocks').pluck().all() as string[]
/** An edit made in another editor: the whole file written in place. */
const editOutside = (from: string, to: string) => writeFileSync(org, readFileSync(org, 'utf8').replace(from, to))
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
async function until(check: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await sleep(25)
  }
}

describe('live reload', () => {
  it('reloads an edit made outside Aleph with nothing pending, and tells the windows', async () => {
    const s = await started()
    editOutside('A note worth keeping', 'Edited in Emacs')
    await until(() => heard.length > 0)
    expect(contentOf(s, NOTE)).toBe('Edited in Emacs')
    expect(heard[0]).toMatchObject({ changed: [NOTE], headings: 1, conflicts: 0 })
    // The index renders what the files hold, as a load of them would.
    expect(serializeWorkspace(ctxOf(s).db)).toBe(readFolderText(folder))
    expect(readOrgFileState(ctxOf(s).db)?.dirty).toBe(false)
  })

  it('reloads nothing for Aleph’s own saves', async () => {
    const s = await started()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph', null)
    await until(() => readFileSync(org, 'utf8').includes('Typed in Aleph'))
    await sleep(800)
    expect(heard).toHaveLength(0)
  })

  it('reloads nothing for the phone’s snapshot, written in the folder’s .aleph/', async () => {
    await started()
    // The open's snapshot, 10 s after it (M2).
    const snapshot = join(root, 'workspace', '.aleph', 'snapshot.json')
    await until(() => existsSync(snapshot), 12_000)
    await sleep(800)
    expect(heard).toHaveLength(0)
  }, 20_000)

  // EA15b part 2d: the note is the writer's own, in the folder's `.aleph/`,
  // and no file of the layout.
  it("reloads nothing for the note of a rename's catch-up", async () => {
    await started()
    mkdirSync(join(folder, '.aleph'), { recursive: true })
    writeFileSync(join(folder, '.aleph', 'labels-behind.json'), `{\n  "${NOTE}": {"name":"A note worth keeping","was":["A note"]}\n}\n`)
    await sleep(800)
    expect(heard).toHaveLength(0)
  })

  it('merges an edit Aleph holds unsaved with one made outside in the same second', async () => {
    const s = await started()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph', null)
    // Claude appends a heading while the save waits.
    appendFileSync(org, '* Appended by Claude\n')
    await until(() => heard.length > 0)
    expect(contentOf(s, NOTE)).toBe('Typed in Aleph')
    expect(contentsOf(s)).toContain('Appended by Claude')
    const text = readFileSync(org, 'utf8')
    expect(text).toContain('* Typed in Aleph\n')
    expect(text).toMatch(/^\* Appended by Claude\n:PROPERTIES:\n:ID: /m)
    expect(heard[0]!.conflicts).toBe(0)
    // Nothing more waits: the merge was the save.
    expect(readOrgFileState(ctxOf(s).db)?.dirty).toBe(false)
  })

  it('keeps Aleph’s text on a heading both changed, and the file’s beside it as a copy', async () => {
    const s = await started()
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph', null)
    editOutside('A note worth keeping', 'Edited in Emacs')
    await until(() => heard.length > 0)
    expect(heard[0]!.conflicts).toBe(1)
    expect(contentOf(s, NOTE)).toBe('Typed in Aleph')
    const contents = contentsOf(s)
    expect(contents).toContain('Edited in Emacs')
    expect(contents.some(c => /^Changed outside Aleph at \d\d:\d\d; Aleph’s edit kept above$/.test(c))).toBe(true)
  })

  it('waits for a file still being written, and loads it once whole', async () => {
    const s = await started()
    appendFileSync(org, '* Half wr')
    await sleep(500)
    expect(heard).toHaveLength(0)
    appendFileSync(org, 'itten\n')
    await until(() => heard.length > 0)
    expect(contentsOf(s)).toContain('Half written')
  })

  it('keeps editing after a reload, into the reloaded index', async () => {
    const s = await started()
    editOutside('Another note', 'Another note, from Emacs')
    await until(() => heard.length > 0)
    updateBlock(ctxOf(s), NOTE, 'Typed after the reload', null)
    await until(() => readFileSync(org, 'utf8').includes('Typed after the reload'))
    expect(readFileSync(org, 'utf8')).toContain('Another note, from Emacs')
  })

  it('merges at quit; the next open loads the merge', () => {
    // The quit comes before the watcher's quiet stretch.
    const s = start()
    updateBlock(ctxOf(s), NOTE, 'Typed a second before quitting', null)
    editOutside('Another note', 'Another note, from Emacs')
    s.close()
    session = null
    const text = readFileSync(org, 'utf8')
    expect(text).toContain('Typed a second before quitting')
    expect(text).toContain('Another note, from Emacs')
    const again = start()
    expect(contentOf(again, NOTE)).toBe('Typed a second before quitting')
    expect(contentOf(again, OTHER)).toBe('Another note, from Emacs')
  })

  it('leaves a file changed outside alone at a quit with nothing pending; the next open loads it', () => {
    const s = start()
    editOutside('A note worth keeping', 'Edited in Emacs')
    s.close()
    session = null
    expect(readFileSync(org, 'utf8')).toContain('Edited in Emacs')
    const again = start()
    expect(contentOf(again, NOTE)).toBe('Edited in Emacs')
  })
})

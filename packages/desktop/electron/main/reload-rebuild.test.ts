// The reload's rebuild (test audit MD15, `session/reload.ts`'s `rebuild`): when the reload by heading refuses the
// files changed outside Aleph, the session builds the index again from every file. A file that drops an anchor's heading
// is one it refuses; the cases make the refusal by a mock of the reload (`refuse.reload`), since the files a loader reads
// back whole are rarely refused. Three cases hold what the rebuild does: from the files alone, merged
// with an edit Aleph holds unsaved, and the old index reopened when the files will not load. A fourth holds a version
// Aleph wrote that comes back with a row deleted since (#2019, docs/plans/returning-files.md): the rebuild brings it back.
//
// The harness is live-reload.test.ts's: a session over a temp folder, an edit made to a file, a wait for the windows to
// hear of it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Sqlite from 'better-sqlite3'
import type { WorkspaceReload } from '@aleph/shared'
import { splitWrittenMark } from '@aleph/org'
import { openDatabase } from './db/index.js'
import { blobId } from './org-file-state.js'
import { serializeWorkspace } from './org-sync/sync.js'
import { readFolderText, writeFolderText } from './org-sync/test-support.js'
import { rebuildHere, type RebuildBehind, type RebuildJob } from './rebuild-behind.js'
import { createBlock, updateBlock } from './services/block-edits.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import { positionAfterLast } from './services/positions.js'
import { trashBlock } from './services/trash.js'
import { deleteForGood } from './services/trash-view.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { sleep, waitUntil, watchArmed } from '../../test-support/session-waits.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

/** The rebuild's load, refused for the cases that hold the old index reopened. */
const refuse = vi.hoisted(() => ({ on: false, asked: 0, reload: false }))
vi.mock('./org-sync/reload-files.js', async (original) => {
  const real = await original<typeof import('./org-sync/reload-files.js')>()
  return {
    ...real,
    reloadByFiles: (...args: Parameters<typeof real.reloadByFiles>) => {
      if (refuse.reload) return { ok: false as const, reason: 'refused for the test' }
      return real.reloadByFiles(...args)
    },
  }
})
vi.mock('./open-workspace.js', async (original) => {
  const real = await original<typeof import('./open-workspace.js')>()
  return {
    ...real,
    openWorkspaceIndex: (...args: Parameters<typeof real.openWorkspaceIndex>) => {
      if (refuse.on && args[2].rebuild === true) {
        refuse.asked++
        return { ok: false as const, error: new Error('refused for the test') }
      }
      return real.openWorkspaceIndex(...args)
    },
  }
})

const HOME = '00000000-0000-0000-0000-000000000008'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}`

let root: string
let folder: string
let org: string
let session: WorkspaceSession | null = null
let heard: WorkspaceReload[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-reload-rebuild-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  org = join(folder, 'home.org')
  heard = []
  refuse.on = false
  refuse.asked = 0
  refuse.reload = true
})

afterEach(() => {
  session?.close()
  session = null
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

async function started(): Promise<WorkspaceSession> {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, (r) => {
    heard.push(r)
  })
  s.open({ path: org, dir: folder, status: 'ready' })
  session = s
  // The watch starts: macOS can drop an event that close to it.
  await watchArmed(folder)
  return s
}

const until = (check: () => boolean, ms = 6000) => waitUntil(check, ms, 25)

const ctxOf = (s: WorkspaceSession) => {
  const ctx = s.getCtx()
  if (ctx === null) throw new Error('the session holds no index')
  return ctx
}
const contentsOf = (s: WorkspaceSession) => ctxOf(s).db.prepare('SELECT content FROM blocks').pluck().all() as string[]
const contentOf = (s: WorkspaceSession, id: string) => ctxOf(s).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string | undefined

/** An edit made in another editor: a row typed at the end of home.org, which the mocked reload refuses. */
function dropHomeOutside(): void {
  writeFileSync(org, `${readFileSync(org, 'utf8')}* A row typed in another editor\n`)
}

describe('a reload by heading that refuses the files builds the index again', () => {
  it('from every file, and the windows hear a reload that names everything', async () => {
    const log = vi.spyOn(console, 'error')
    const s = await started()
    dropHomeOutside()
    await until(() => heard.length > 0)
    expect(heard).toHaveLength(1)
    expect(log.mock.calls.some((call) => String(call[0]).startsWith('[org] the reload by heading refused the files'))).toBe(true)
    // Built again from the files: the new row is in.
    expect(contentsOf(s)).toContain('A row typed in another editor')
    // The index writes the files it was built from.
    expect(serializeWorkspace(ctxOf(s).db)).toBe(readFolderText(folder))
  })

  it('merged with an edit Aleph holds unsaved, which stays', async () => {
    const s = await started()
    updateBlock(ctxOf(s), OTHER, 'Typed in Aleph', null)
    dropHomeOutside()
    await until(() => heard.length > 0)
    expect(contentsOf(s)).toContain('A row typed in another editor')
    // The edit made in Aleph is merged into what the files hold.
    expect(contentOf(s, OTHER)).toBe('Typed in Aleph')
    expect(readFileSync(org, 'utf8')).toContain('Typed in Aleph')
  })

  it('leaves the old index in place when the files will not load, and keeps working on it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = await started()
    refuse.on = true
    dropHomeOutside()
    await until(() => refuse.asked > 0)
    await sleep(500)
    // Nothing was reloaded: the windows heard no reload, and the index holds what it held.
    expect(heard).toHaveLength(0)
    expect(contentOf(s, NOTE)).toBe('A note worth keeping')
    // An edit made in Aleph still lands, in the index the session reopened.
    refuse.on = false
    updateBlock(ctxOf(s), NOTE, 'Typed after the refusal', null)
    expect(contentOf(s, NOTE)).toBe('Typed after the refusal')
  })

  it('a returning file whose reload by heading is refused brings its rows back through the rebuild and keeps the edits', async () => {
    const log = vi.spyOn(console, 'error')
    const s = await started()
    /** Saved: home.org holds what `check` asks of it and Aleph's mark, and the save's one second has passed. */
    const saved = async (check: (text: string) => boolean) => {
      const marked = (text: string) => splitWrittenMark(text).mark === blobId(splitWrittenMark(text).body)
      await until(() => check(readFileSync(org, 'utf8')) && marked(readFileSync(org, 'utf8')))
      await sleep(1500)
      return readFileSync(org, 'utf8')
    }
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph first', null)
    const before = await saved((text) => text.includes('Typed in Aleph first'))
    trashBlock(ctxOf(s), OTHER)
    deleteForGood(ctxOf(s), [OTHER])
    updateBlock(ctxOf(s), NOTE, 'Typed in Aleph since', null)
    await saved((text) => text.includes('Typed in Aleph since') && !text.includes('Another note'))
    heard = []

    // The version Aleph wrote before the delete comes back.
    writeFileSync(org, before)
    await until(() => heard.length > 0)
    expect(log.mock.calls.some((call) => String(call[0]).startsWith('[org] the reload by heading refused the files'))).toBe(true)
    expect(contentOf(s, OTHER)).toBe('Another note')
    expect(contentOf(s, NOTE)).toBe('Typed in Aleph since')
    await until(() => readFileSync(org, 'utf8').includes('Another note') && readFileSync(org, 'utf8').includes('Typed in Aleph since'))
  }, 30_000)
})

describe('the save after a swap, whose reload of a new file is refused (#2083)', () => {
  const month = () => join(folder, 'calendar', '2027-03.org')
  const THEIRS = '#+title: 2027-03 March\n* 2027-03-09 Tuesday\n** Water the ferns\n'

  /**
   * A session swapped onto an index whose new load adds the first row of a
   * month, while another app makes that month's file: the save after the
   * swap finds a file no record names, and the reload by heading refuses it.
   */
  async function swappedOntoNewFile(): Promise<WorkspaceSession> {
    refuse.reload = false
    const before = createWorkspaceSession(join(root, 'app'), 'build-1')
    before.open({ path: org, dir: folder, status: 'ready' })
    before.close()
    const db = new Sqlite(join(workspaceIndexDir(join(root, 'app'), folder), 'index.db'))
    db.prepare("UPDATE org_file_state SET build = 'load:0'").run()
    db.close()
    const start = (job: RebuildJob): RebuildBehind => {
      const run = rebuildHere(job)
      return {
        done: run.done.then((result) => {
          const built = openDatabase(job.dir, job.name)
          const ctx = { db: built, requestOrgSync: () => {} }
          const { dayId } = getOrCreateDate(ctx, 2027, 3, 5)
          createBlock(ctx, 'First row of the month', null, dayId, positionAfterLast(built, dayId))
          built.close()
          mkdirSync(join(folder, 'calendar'), { recursive: true })
          writeFileSync(month(), THEIRS)
          refuse.reload = true
          return result
        }),
        stop: run.stop,
      }
    }
    const s = createWorkspaceSession(join(root, 'app'), 'build-2', undefined, undefined, undefined, null, undefined, start)
    session = s
    s.open({ path: org, dir: folder, status: 'ready' })
    const kept = ctxOf(s).db
    await until(() => ctxOf(s).db !== kept)
    return s
  }

  it('builds the index again with both, and the session goes on', async () => {
    const s = await swappedOntoNewFile()
    expect(contentsOf(s)).toEqual(expect.arrayContaining(['First row of the month', 'Water the ferns']))
    expect(readFileSync(month(), 'utf8')).toContain('First row of the month')
    expect(readFileSync(month(), 'utf8')).toContain('Water the ferns')
    updateBlock(ctxOf(s), OTHER, 'Typed after the swap', null)
    await until(() => readFileSync(org, 'utf8').includes('Typed after the swap'))
  })

  it('leaves the file as the other app made it while it will not load, and writes both once it does', async () => {
    refuse.on = true
    const s = await swappedOntoNewFile()
    expect(refuse.asked).toBeGreaterThan(0)
    expect(readFileSync(month(), 'utf8')).toBe(THEIRS)
    expect(contentsOf(s)).toContain('First row of the month')
    refuse.on = false
    refuse.reload = false
    // The next save goes through the reload again.
    updateBlock(ctxOf(s), OTHER, 'Typed after the swap', null)
    await until(() => readFileSync(month(), 'utf8').includes('First row of the month'))
    expect(readFileSync(month(), 'utf8')).toContain('Water the ferns')
    await until(() => readFileSync(org, 'utf8').includes('Typed after the swap'))
    expect(contentsOf(s)).toEqual(expect.arrayContaining(['First row of the month', 'Water the ferns', 'Typed after the swap']))
  })
})

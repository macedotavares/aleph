// A save's bytes through the thread pool (EA15b, part 1c,
// docs/plans/ea15-the-budgets.md): its render made on the main process, its
// texts' blob ids hashed and its files staged off it, the save landing in one
// tick with its record. Every save here goes through the pool
// (`ALEPH_SAVE_POOL_BYTES=0`). A write that lands while a save flies keeps
// the index marked and is the next save's; a quit, or anything that reads the
// folder, lands it first; a row left meanwhile cuts the version its edit
// reaches; a save that fails gives its edits to the next.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFolderText } from './org-sync/test-support.js'
import { EncodedText, blobId, readOrgFileRecords, readOrgFileState } from './org-file-state.js'
import { startSaveBytes, type SaveBytes } from './save-bytes.js'
import { updateBlock } from './services/blocks.js'
import { LastWritten, lastWrittenDir, orgWriteStaging } from './workspace-folder.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { workspaceKey } from './workspace-index.js'
import { createGit } from './history/git.js'
import { HISTORY_REPO } from './history/workspace-history.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const GIT = fileURLToPath(new URL('../../node_modules/dugite/git/bin/git', import.meta.url))
const NOTE = 'fb000000-0000-4000-a000-000000000001'
const stamp = '[2026-10-08 Thu 09:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}`

let root: string
let session: WorkspaceSession | null = null
let pool: string | undefined

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-save-pool-'))
  mkdirSync(join(root, 'workspace'), { recursive: true })
  writeFolderText(join(root, 'workspace'), ORG)
  pool = process.env['ALEPH_SAVE_POOL_BYTES']
  process.env['ALEPH_SAVE_POOL_BYTES'] = '0'
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  if (pool === undefined) delete process.env['ALEPH_SAVE_POOL_BYTES']
  else process.env['ALEPH_SAVE_POOL_BYTES'] = pool
  rmSync(root, { recursive: true, force: true })
})

const folder = () => join(root, 'workspace')
const home = () => readFileSync(join(folder(), 'home.org'), 'utf8')

function start(saveBytes?: () => SaveBytes): WorkspaceSession {
  const s = createWorkspaceSession(
    join(root, 'app'),
    'build-1',
    undefined,
    undefined,
    undefined,
    GIT,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    saveBytes,
  )
  s.open({ path: join(folder(), 'home.org'), dir: folder(), status: 'ready' })
  session = s
  return s
}

const ctx = (s: WorkspaceSession) => s.getCtx()!
const marked = (s: WorkspaceSession) => readOrgFileState(ctx(s).db)!.dirty
/** The files a save left in app data: none once each save has landed and the pool's own are gone. */
const staged = (s: WorkspaceSession) => {
  const dir = orgWriteStaging(ctx(s).indexDir!)
  return existsSync(dir) ? readdirSync(dir) : []
}
/** Typed into the note, and its save come due: the save's bytes go to the pool, and the call returns before they land. */
function typeAndSave(s: WorkspaceSession, text: string): void {
  updateBlock(ctx(s), NOTE, text, null)
  vi.advanceTimersByTime(1_000)
}
/** Real time for the pool, fake time moving a little with each look. */
const landed = (check: () => void) => vi.waitFor(check, { interval: 5, timeout: 4_000 })

const repo = () => join(root, 'app', 'workspaces', workspaceKey(folder()), HISTORY_REPO)
const subjects = () =>
  createGit(GIT, repo())
    .runSync(['log', '--format=%s', 'main'])
    .split('\n')
    .filter(line => line !== '')
const headText = () => createGit(GIT, repo()).runSync(['cat-file', 'blob', 'main:home.org'])

describe("a save's bytes through the thread pool", () => {
  it('land after the call that rendered them, with their record, their copy and its mark in the same tick', async () => {
    vi.useFakeTimers()
    const s = start()
    typeAndSave(s, 'Through the pool')
    // Rendered, and on its way: the folder and its record don't hold it yet.
    expect(home()).not.toContain('Through the pool')
    expect(marked(s)).toBe(true)

    await landed(() => expect(home()).toContain('Through the pool'))
    const text = home()
    expect(readOrgFileRecords(ctx(s).db).get('home.org')?.blob).toBe(blobId(text))
    expect(marked(s)).toBe(false)
    expect(new LastWritten(lastWrittenDir(ctx(s).indexDir!)).rendered('home.org')).toBe(text)
    expect(staged(s)).toEqual([])
  })

  it('a write that lands while one flies keeps the index marked, and is the next save’s', async () => {
    vi.useFakeTimers()
    const s = start()
    typeAndSave(s, 'First, in flight')
    updateBlock(ctx(s), NOTE, 'Second, typed meanwhile', null)

    await landed(() => expect(home()).toContain('First, in flight'))
    // The index holds an edit the files lack: an open after a crash knows it.
    expect(marked(s)).toBe(true)

    vi.advanceTimersByTime(1_000)
    await landed(() => expect(home()).toContain('Second, typed meanwhile'))
    expect(marked(s)).toBe(false)
    expect(readOrgFileRecords(ctx(s).db).get('home.org')?.blob).toBe(blobId(home()))
  })

  it('a quit lands it at once, and the pool’s own staged files go once its writes finish', async () => {
    vi.useFakeTimers()
    const s = start()
    typeAndSave(s, 'Typed just before the quit')
    const indexDir = ctx(s).indexDir!
    s.close()
    session = null
    expect(home()).toContain('Typed just before the quit')
    await landed(() => expect(readdirSync(orgWriteStaging(indexDir))).toEqual([]))
  })

  it('a row left while it flies cuts the version that holds the row’s edit', async () => {
    vi.useFakeTimers()
    const s = start()
    await ctx(s).history!.settled()
    const before = subjects().length

    typeAndSave(s, 'Left while its save flew')
    ctx(s).cutVersion!()
    await landed(() => expect(home()).toContain('Left while its save flew'))
    await ctx(s).history!.settled()
    expect(subjects()).toHaveLength(before + 1)
    expect(headText()).toContain('Left while its save flew')

    // Typed again after the render: the cut waits for that save, and takes both.
    typeAndSave(s, 'Third, in flight')
    updateBlock(ctx(s), NOTE, 'Fourth, then the row left', null)
    ctx(s).cutVersion!()
    await landed(() => expect(home()).toContain('Third, in flight'))
    await ctx(s).history!.settled()
    expect(subjects()).toHaveLength(before + 1)
    vi.advanceTimersByTime(1_000)
    await landed(() => expect(home()).toContain('Fourth, then the row left'))
    await ctx(s).history!.settled()
    expect(subjects()).toHaveLength(before + 2)
    expect(headText()).toContain('Fourth, then the row left')
  })

  // EA15b part 2d, decision 9: a save that flies has its bytes made on the
  // save thread, started at the first such save and stopped with the session.
  it('a large file’s bytes come from the save thread, and land as its render', async () => {
    vi.useFakeTimers()
    // The thread's TypeScript runs through tsx, by a shim that registers it.
    process.env['ALEPH_TSX_WORKER_ENTRY'] = resolve(import.meta.dirname, 'save-bytes-worker.ts')
    const asked: string[][] = []
    let started = 0
    let stopped = 0
    const s = start(() => {
      started++
      const thread = startSaveBytes(resolve(import.meta.dirname, '../../test-support/tsx-worker.mjs'))
      return {
        encode: texts => {
          asked.push(texts.map(([path]) => path))
          return thread.encode(texts)
        },
        stop: () => {
          stopped++
          thread.stop()
        },
      }
    })
    expect(started).toBe(0)
    // Each text that takes the thread's bytes, and whether it had made its own by then.
    const taken: Array<{ text: string; made: boolean }> = []
    const took = EncodedText.prototype.took
    vi.spyOn(EncodedText.prototype, 'took').mockImplementation(function (this: EncodedText, framed, blob, size) {
      taken.push({ text: this.text, made: this.made })
      took.call(this, framed, blob, size)
    })
    const long = `A note of two mebibytes, à mão: ${'é'.repeat(1 << 20)}`
    typeAndSave(s, long)
    expect(home()).not.toContain('A note of two mebibytes')

    await vi.waitFor(() => expect(home()).toContain('A note of two mebibytes'), { interval: 5, timeout: 10_000 })
    const text = home()
    expect(Buffer.byteLength(text)).toBeGreaterThan(2 << 20)
    expect(text).toContain(long)
    expect(readOrgFileRecords(ctx(s).db).get('home.org')?.blob).toBe(blobId(text))
    expect(new LastWritten(lastWrittenDir(ctx(s).indexDir!)).rendered('home.org')).toBe(text)
    expect(marked(s)).toBe(false)
    expect(started).toBe(1)
    expect(asked).toEqual([['home.org']])
    expect(taken).toEqual([{ text, made: false }])
    expect(staged(s)).toEqual([])

    s.close()
    session = null
    expect(stopped).toBe(1)
  })

  it('a save whose files could not be staged leaves its edit to the next save', async () => {
    vi.useFakeTimers()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = start()
    const staging = orgWriteStaging(ctx(s).indexDir!)
    rmSync(staging, { recursive: true, force: true })
    writeFileSync(staging, 'in the way')

    typeAndSave(s, 'Typed while app data was in the way')
    await landed(() => expect(errors.mock.calls.some(call => String(call[0]).startsWith('[org] a save failed'))).toBe(true))
    expect(home()).not.toContain('Typed while app data was in the way')
    expect(marked(s)).toBe(true)

    // Out of the way: the next save, here a quit's, writes it.
    rmSync(staging, { force: true })
    s.flush()
    expect(home()).toContain('Typed while app data was in the way')
    expect(marked(s)).toBe(false)
    expect(readOrgFileRecords(ctx(s).db).get('home.org')?.blob).toBe(blobId(home()))
  })
})

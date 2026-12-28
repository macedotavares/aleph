// The turns of the search nodes bound to a time (test audit MD15, `session/kept.ts`'s `armMidnight` and its later
// turn): a search node whose query reads the
// clock changes at local midnight with nothing written, so the session names it then and every window reads it again,
// and the turn is armed for the next midnight. A node whose answer no re-test keeps is named a second after the write
// that touched it. search-kept.test.ts holds which nodes the keeper names; this holds the session's timers and what
// they send.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { present } from '@aleph/shared'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock } from './services/block-edits.js'
import { executeSearchQuery } from './services/search.js'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'

/** A window that keeps the `results` of each change set it is sent, while `heard` is on. */
const window = vi.hoisted(() => ({ heard: false, results: [] as string[][] }))
vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () =>
      window.heard
        ? [
            {
              webContents: {
                send: (_channel: string, changes: { results: string[] }) => {
                  window.results.push([...changes.results])
                },
              },
            },
          ]
        : [],
  },
}))

/** The search results the session told the windows to read again, in order. */
const sent = vi.hoisted(() => ({ results: [] as string[][] }))
vi.mock('./ipc/graph-changed.js', async (original) => {
  const real = await original<typeof import('./ipc/graph-changed.js')>()
  return {
    ...real,
    sendSearchResults: (nodes: readonly string[]) => {
      sent.results.push([...nodes])
      real.sendSearchResults(nodes)
    },
  }
})

const THIS_WEEK = 'aa000000-0000-4000-a000-000000000011'
const TYPED = 'aa000000-0000-4000-a000-000000000012'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n${extra}:END:\n`
const QUERY = (filter: object) => `:KIND: search\n:QUERY: ${JSON.stringify({ filter })}\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Made this week
${drawer(THIS_WEEK, QUERY({ kind: 'time', field: 'created', op: 'within', days: 7 }))}*** Typed words
${drawer(TYPED, QUERY({ kind: 'text', text: 'week' }))}`

let root: string
let session: WorkspaceSession | null = null

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-midnight-'))
  const folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  sent.results = []
  window.heard = false
  window.results = []
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date(2026, 9, 20, 22, 0) })
  session = createWorkspaceSession(join(root, 'app'), 'build-1', undefined, () => {})
  session.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' })
})

afterEach(() => {
  session?.close()
  session = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const DAY = 24 * 60 * 60 * 1000

describe('the turns of the search nodes bound to a time', () => {
  it('names the search nodes that read the clock when the day turns, and again the day after', async () => {
    const ctx = session?.getCtx()
    if (ctx === null || ctx === undefined) throw new Error('the session holds no index')
    for (const id of [THIS_WEEK, TYPED]) {
      const row = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id)
      expect(row, `node ${id} is in the index`).toBeDefined()
    }
    const query = (id: string) => JSON.parse(String(ctx.db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(id))) as never
    await executeSearchQuery(ctx, THIS_WEEK, query(THIS_WEEK))
    await executeSearchQuery(ctx, TYPED, query(TYPED))
    // Two hours before midnight: nothing is named yet.
    vi.advanceTimersByTime(60 * 60 * 1000)
    expect(sent.results).toEqual([])
    // Past it: the node that reads the clock is named, and the one that does not is left.
    vi.advanceTimersByTime(60 * 60 * 1000 + 5000)
    expect(sent.results).toEqual([[THIS_WEEK]])
    // The turn arms itself for the next midnight.
    vi.advanceTimersByTime(DAY)
    expect(sent.results).toEqual([[THIS_WEEK], [THIS_WEEK]])
  })

  // A query whose answer changes with the clock is not kept by a re-test of the rows a write changes: its node is named
  // once writing pauses, a second after the last change set (`later`), in a change set of its own.
  it('names a node whose answer changes with the clock a second after a write, not at once', async () => {
    const ctx = session?.getCtx()
    if (ctx === null || ctx === undefined) throw new Error('the session holds no index')
    const query = JSON.parse(String(ctx.db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(THIS_WEEK))) as never
    await executeSearchQuery(ctx, THIS_WEEK, query)
    window.heard = true
    createBlock(ctx, 'Made just now', null, '00000000-0000-0000-0000-000000000008', 'zz')
    await vi.advanceTimersByTimeAsync(500)
    expect(sent.results).toEqual([])
    // The write's own change set went out, and it names no search node's answer.
    expect(window.results).toEqual([[]])
    await vi.advanceTimersByTimeAsync(600)
    expect(sent.results).toEqual([[THIS_WEEK]])
    expect(window.results).toEqual([[], [THIS_WEEK]])
  })

  // The final save before a rename moves the folder stops the session's timers. When it fails the session stays open,
  // and a node still waiting for its second was forgotten: its results stayed as they were until its next change (#2113).
  it('names the node still waiting when a last save leaves the session open', async () => {
    const ctx = present(session?.getCtx())
    const query = JSON.parse(String(ctx.db.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(THIS_WEEK))) as never
    await executeSearchQuery(ctx, THIS_WEEK, query)
    window.heard = true
    createBlock(ctx, 'Made just now', null, '00000000-0000-0000-0000-000000000008', 'zz')
    await vi.advanceTimersByTimeAsync(300)
    session?.flush()
    expect(sent.results).toEqual([])
    await vi.advanceTimersByTimeAsync(1100)
    expect(sent.results).toEqual([[THIS_WEEK]])
  })
})

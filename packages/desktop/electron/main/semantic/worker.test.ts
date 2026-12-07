// The semantic index's worker (docs/plans/s2-semantic-index.md, EA9, `worker.ts`), run in this process with its
// parent port stood in for and the model stubbed (MD16, docs/test-audit.md): the pass a start owes, what a sync
// embeds, what a search, Related and the similarity answer, the background band, and what a stop leaves for the
// next start. The model's stand-in makes a vector from a text's words, so a search finds the row sharing one.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { APP_MODEL } from '@aleph/embeddings'
import { DB_FILENAME, openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { updateBlock } from '../services/block-edits.js'
import type { Ctx } from '../services/context.js'
import { openVectorStore } from './vector-store.js'
import type { WorkerReply, WorkerRequest } from './worker-protocol.js'

const { embedded, bands, create, disposed, failing } = vi.hoisted(() => {
  const embedded: string[] = []
  const bands: boolean[] = []
  const disposed = { count: 0 }
  /** The next embedding fails with this message. */
  const failing: { next: string | null } = { next: null }
  const create = vi.fn()
  return { embedded, bands, create, disposed, failing }
})

vi.mock('@aleph/embeddings', async (original) => ({
  ...(await original<typeof import('@aleph/embeddings')>()),
  createOnnxEmbedder: create,
}))
vi.mock('../platform.js', async (original) => ({
  ...(await original<typeof import('../platform.js')>()),
  IS_MAC: true,
  backgroundBand: (_pid: number, inside: boolean, done: (error: Error | null) => void) => {
    bands.push(inside)
    done(null)
  },
}))

/** A unit vector from a text's words: two texts sharing a word are close. */
function vectorOf(text: string, dimensions: number): Float32Array {
  const v = new Float32Array(dimensions)
  for (const word of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    const h = createHash('sha256').update(word).digest()
    for (let k = 0; k < 8; k++) {
      const slot = ((h[k] ?? 0) * 7 + k) % dimensions
      v[slot] = (v[slot] ?? 0) + 1
    }
  }
  const n = Math.hypot(...v) || 1
  return v.map((x) => x / n)
}

const STAMP = '[2026-09-30 Wed 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const id = (n: number) => `aa000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const SHOP = id(1)
const SHIPPING = id(2)
const RECIPE = id(3)
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** Loja online Lusomar\n${drawer(SHOP)}` +
  `**** Portes grátis a partir de 35 euros\n${drawer(SHIPPING)}` +
  `*** Receita de bacalhau com natas\n${drawer(RECIPE)}`

class FakePort {
  handlers: Array<(event: { data: WorkerRequest }) => void> = []
  replies: WorkerReply[] = []
  on(_event: 'message', handler: (event: { data: WorkerRequest }) => void): void {
    this.handlers.push(handler)
  }
  postMessage(reply: WorkerReply): void {
    this.replies.push(reply)
  }
  send(message: WorkerRequest): void {
    for (const handler of this.handlers) handler({ data: message })
  }
}

let dir: string
let db: Database
let ctx: Ctx
let port: FakePort
let nextId = 1

const vectorsPath = () => join(dir, 'vectors.db')

/** The worker loaded afresh, with a parent port of its own; it has not been sent `start`. */
async function load(): Promise<FakePort> {
  vi.resetModules()
  port = new FakePort()
  Object.defineProperty(process, 'parentPort', { value: port, configurable: true })
  await import('./worker.js')
  return port
}

const start = (rebuilt = false): WorkerRequest => ({
  type: 'start',
  indexPath: join(dir, DB_FILENAME),
  vectorsPath: vectorsPath(),
  modelDir: '/models',
  threads: 1,
  rebuilt,
})

/** A worker started, with its first pass done. */
async function started(rebuilt = false): Promise<FakePort> {
  await load()
  port.send(start(rebuilt))
  await settled()
  return port
}

/** The replies, once the last pass has ended (a whole pass says so; a pass by change leaves a status). */
async function settled(): Promise<void> {
  await vi.waitFor(async () => {
    const status = await ask({ type: 'status' })
    expect(status).toMatchObject({ type: 'status', status: { indexing: false } })
  })
}

/** What a request carries besides its id. */
type Asked = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

/** A request answered: the reply that carries its id. */
async function ask(message: Asked): Promise<WorkerReply> {
  const requestId = nextId++
  port.send({ ...message, id: requestId })
  const answered = () => port.replies.find((r) => 'id' in r && r.id === requestId)
  await vi.waitFor(() => {
    expect(answered()).toBeDefined()
  })
  const reply = answered()
  if (reply === undefined) throw new Error('the worker did not answer')
  return reply
}

/** A stop, which ends the process: the exit thrown here as it would end the worker. */
function stop(): void {
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exit ${String(code)}`)
  })
  expect(() => {
    port.send({ type: 'stop' })
  }).toThrow('exit 0')
}

const wholes = () => port.replies.filter((r) => r.type === 'whole').map((r) => r.running)
const hitsOf = (reply: WorkerReply) => (reply.type === 'search' ? reply.hits.map((h) => h.blockId) : [])

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-semantic-worker-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
  embedded.length = 0
  bands.length = 0
  disposed.count = 0
  failing.next = null
  create.mockReset()
  create.mockImplementation(() =>
    Promise.resolve({
      modelId: APP_MODEL.id,
      dimensions: APP_MODEL.dimensions,
      embed: (texts: readonly string[]) => {
        if (failing.next !== null) {
          const message = failing.next
          failing.next = null
          return Promise.reject(new Error(message))
        }
        embedded.push(...texts)
        return Promise.resolve(texts.map((t) => vectorOf(t, APP_MODEL.dimensions)))
      },
      dispose: () => {
        disposed.count++
        return Promise.resolve()
      },
    }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('a worker that starts', () => {
  it('builds the vectors of every row on a first start, and says a whole pass ran', async () => {
    await started()
    expect(wholes()).toEqual([true, false])
    expect(port.replies.filter((r) => r.type === 'passed').length).toBeGreaterThanOrEqual(2)
    const store = openVectorStore(vectorsPath(), APP_MODEL)
    expect([...store.hashes().keys()].sort()).toEqual([SHOP, SHIPPING, RECIPE].sort())
    expect(store.whole()).toBeNull()
    store.close()
    expect(embedded.length).toBe(3)
    expect(create).toHaveBeenCalledTimes(1)
    expect(await ask({ type: 'status' })).toMatchObject({ status: { model: APP_MODEL.id, indexed: 3, total: 3, indexing: false, error: null } })
  })

  it('reads the files and the model where the start says', async () => {
    await started()
    expect(create).toHaveBeenCalledWith(APP_MODEL, '/models', expect.objectContaining({ threads: 1 }))
  })

  it('owes no pass to a store its last session stopped, and checks every vector, embedding none, after a crash or a rebuilt index', async () => {
    await started()
    stop()
    const embeddedFirst = embedded.length
    // The second start finds the store stopped, and the vectors current: nothing to do.
    await started()
    expect(wholes()).toEqual([])
    // This one is left running when the third starts: a crash.
    await started()
    expect(wholes()).toEqual([true, false])
    expect(embedded.length).toBe(embeddedFirst)
    stop()
    // The index built again from the file: every vector checked.
    await started(true)
    expect(wholes()).toEqual([true, false])
    expect(embedded.length).toBe(embeddedFirst)
  })

  it('reads its status as idle before it has started', async () => {
    await load()
    expect(await ask({ type: 'status' })).toMatchObject({ status: { indexed: 0, total: 0, indexing: false, error: null } })
    expect(hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 3 }))).toEqual([])
    expect(hitsOf(await ask({ type: 'related', blockId: SHOP, levels: [], decay: 0.5, limit: 3 }))).toEqual([])
  })
})

describe('what a worker answers', () => {
  it('searches the nearest rows to what is asked, and within the rows named', async () => {
    await started()
    expect(hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 3 }))[0]).toBe(RECIPE)
    expect(hitsOf(await ask({ type: 'search', query: 'loja lusomar', limit: 3 }))[0]).toBe(SHOP)
    expect(hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 3, within: [SHIPPING] }))).toEqual([SHIPPING])
    expect(hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 1 }))).toHaveLength(1)
    expect(hitsOf(await ask({ type: 'search', query: '   ', limit: 3 }))).toEqual([])
  })

  it('keeps the pool of a clause, so asking it again embeds nothing', async () => {
    await started()
    const first = hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 3, kept: true }))
    const second = hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 3, kept: true }))
    expect(second).toEqual(first)
    expect(embedded.filter((t) => t === 'bacalhau')).toHaveLength(1)
    await ask({ type: 'search', query: 'bacalhau', limit: 3 })
    await ask({ type: 'search', query: 'bacalhau', limit: 3 })
    expect(embedded.filter((t) => t === 'bacalhau')).toHaveLength(3)
  })

  it('answers a search of an index with no vectors with none', async () => {
    db.prepare('DELETE FROM blocks').run()
    await started()
    expect(hitsOf(await ask({ type: 'search', query: 'bacalhau', limit: 3 }))).toEqual([])
    expect(embedded).toEqual([])
  })

  it('answers Related with the rows nearest a page, and none for a page with no vector', async () => {
    await started()
    const near = await ask({ type: 'related', blockId: SHOP, levels: [[SHIPPING]], decay: 0.5, limit: 3 })
    expect(near.type).toBe('search')
    expect(hitsOf(near).length).toBeGreaterThan(0)
    expect(hitsOf(await ask({ type: 'related', blockId: 'no-such-block', levels: [], decay: 0.5, limit: 3 }))).toEqual([])
  })

  it('scores each row by each column, NaN where either has no vector', async () => {
    await started()
    const reply = await ask({
      type: 'similarity',
      rows: [
        { blockId: SHOP, levels: [] },
        { blockId: 'no-such-block', levels: [] },
      ],
      cols: [
        { blockId: SHOP, levels: [] },
        { blockId: RECIPE, levels: [] },
      ],
      decay: 0.5,
    })
    expect(reply.type).toBe('similarity')
    const scores = reply.type === 'similarity' ? Array.from(reply.scores) : []
    expect(scores).toHaveLength(4)
    expect(scores[0]).toBeCloseTo(1, 3)
    expect(scores[1]).toBeLessThan(0.9)
    expect(scores.slice(2).every(Number.isNaN)).toBe(true)
  })
})

describe('a sync', () => {
  it('embeds what changed, and only that, and the search finds it', async () => {
    await started()
    const before = embedded.length
    updateBlock(ctx, RECIPE, 'Receita de feijoada', null)
    port.send({ type: 'sync', changes: { blocks: [RECIPE], renamed: [RECIPE], moved: [], lists: [] } })
    await settled()
    expect(embedded.slice(before)).toHaveLength(1)
    expect(embedded.at(-1)).toContain('feijoada')
    expect(hitsOf(await ask({ type: 'search', query: 'feijoada', limit: 1 }))).toEqual([RECIPE])
    // The change was taken: a store read now owes nothing.
    const store = openVectorStore(vectorsPath(), APP_MODEL)
    expect(store.pending().upTo).toBe(0)
    store.close()
  })

  it('asks for another pass when it comes while one runs, and takes both', async () => {
    await started()
    updateBlock(ctx, RECIPE, 'Receita de feijoada', null)
    port.send({ type: 'sync', changes: { blocks: [RECIPE], renamed: [], moved: [], lists: [] } })
    updateBlock(ctx, SHOP, 'Loja de brinquedos', null)
    port.send({ type: 'sync', changes: { blocks: [SHOP], renamed: [], moved: [], lists: [] } })
    await settled()
    expect(hitsOf(await ask({ type: 'search', query: 'feijoada', limit: 1 }))).toEqual([RECIPE])
    expect(hitsOf(await ask({ type: 'search', query: 'brinquedos', limit: 1 }))).toEqual([SHOP])
  })

  it('says a pass failed in the status, keeps what it was sent, and takes it at the next pass', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await started()
    updateBlock(ctx, RECIPE, 'Receita de feijoada', null)
    failing.next = 'the model broke'
    port.send({ type: 'sync', changes: { blocks: [RECIPE], renamed: [], moved: [], lists: [] } })
    await settled()
    expect(await ask({ type: 'status' })).toMatchObject({ status: { error: 'the model broke', indexing: false } })
    expect(embedded.some((t) => t.includes('feijoada'))).toBe(false)
    port.send({ type: 'sync', changes: { blocks: [SHOP], renamed: [], moved: [], lists: [] } })
    await settled()
    expect(await ask({ type: 'status' })).toMatchObject({ status: { error: null } })
    expect(hitsOf(await ask({ type: 'search', query: 'feijoada', limit: 1 }))).toEqual([RECIPE])
  })

  it('checks every vector again when the index file was built again', async () => {
    await started()
    const before = embedded.length
    port.send({ type: 'reopen' })
    await vi.waitFor(() => {
      expect(wholes()).toEqual([true, false, true, false])
    })
    expect(embedded.length).toBe(before)
    // The new connection reads the rows as they are.
    updateBlock(ctx, RECIPE, 'Receita de feijoada', null)
    port.send({ type: 'sync', changes: { blocks: [RECIPE], renamed: [], moved: [], lists: [] } })
    await settled()
    expect(hitsOf(await ask({ type: 'search', query: 'feijoada', limit: 1 }))).toEqual([RECIPE])
  })
})

describe('the background band', () => {
  it('starts inside it, leaves it when told, and goes back', async () => {
    await started()
    expect(bands).toEqual([true])
    port.send({ type: 'band', lifted: true })
    await vi.waitFor(() => {
      expect(bands).toEqual([true, false])
    })
    port.send({ type: 'band', lifted: false })
    await vi.waitFor(() => {
      expect(bands).toEqual([true, false, true])
    })
  })

  it('leaves it for as long as a search waits on the model', async () => {
    await started()
    await ask({ type: 'search', query: 'bacalhau', limit: 1 })
    await vi.waitFor(() => {
      expect(bands).toEqual([true, false, true])
    })
  })
})

describe('the model', () => {
  it('is let go after ten minutes of quiet, and loaded again for the next need', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await started()
    expect(create).toHaveBeenCalledTimes(1)
    // A little less than ten minutes, to leave the fake clock's steps while the start settled out of it.
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000 - 30_000)
    expect(disposed.count).toBe(0)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(disposed.count).toBe(1)
    await ask({ type: 'search', query: 'bacalhau', limit: 1 })
    expect(create).toHaveBeenCalledTimes(2)
  })
})

describe('a stop', () => {
  it('says the session ended as it should, and leaves the store to the next start', async () => {
    await started()
    const open = openVectorStore(vectorsPath(), APP_MODEL)
    expect(open.crashed()).toBe(true)
    open.close()
    stop()
    const after = openVectorStore(vectorsPath(), APP_MODEL)
    expect(after.crashed()).toBe(false)
    expect(after.hashes().size).toBe(3)
    after.close()
  })
})

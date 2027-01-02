// The cost of reading another person's node against the budgets of the N5 plan
// (step 15): a head read from the cache, a tree of 1,000 blocks read, checked
// and stored, the shape check of the largest answer the limits allow, ten heads
// of one instance in flight, and room made in a cache at its limit. The tree and
// the heads are read from a scratch instance through its proxy. A hold is the
// longest gap between two turns of the event loop.
//
// On demand, with the perf suite: ALEPH_PERF=1 (pnpm test:perf read-perf), on
// the Mac, never while EA15's measuring lock is held. Each number is logged.
// Every identity, handle and text is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import {
  ALL_BYTES_MOST,
  ANSWER_BYTES_MOST,
  AT_ONCE_INSTANCE,
  NODE_BLOCKS_MOST,
  present,
  TREE_READ_MOST,
  type PublicKeyHex,
  type RemoteReference,
  type SignedBlock,
} from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startProxiedInstance, type ProxyInstance } from '../../../test-support/proxy-instance.js'
import { publishAs, type RemoteAuthorFixture } from '../../../test-support/remote-author.js'
import { aimedFetch, openTestCache, testReader } from '../../../test-support/remote-reading.js'
import type { ScratchInstance } from '../../../test-support/scratch-instance.js'
import { remoteClientOf, type ClientOf } from './client.js'
import { readUnder } from './read.js'
import { makeRemote, type YesList } from './service.js'
import { keptBytes, makeRoom, nodeOf, putBlocks, putNode, type ReadBlock } from './store.js'

const HEAD_LINE_MS = 5
const SLICE_LINE_MS = 20
const TREE_LINE_MS = 1000
const SHAPE_LINE_MS = 100
const ROOM_LINE_MS = 50

const idOf = (group: number, n: number): string => `be${String(group).padStart(6, '0')}-0000-4000-a000-${String(n).padStart(12, '0')}`
const ROOT = idOf(0, 1)
const HEADS = 10

const round = (ms: number): number => Math.round(ms * 100) / 100
const log = (line: string): void => {
  console.log(`MEASURED ${line}`)
}

/** Watches the event loop: `longest()` is the longest gap between two of its turns since the last `reset()`. */
function watchTurns(): { reset(): void; longest(): number; stop(): void } {
  const watch = { on: true, last: performance.now(), longest: 0 }
  const turn = (): void => {
    const now = performance.now()
    watch.longest = Math.max(watch.longest, now - watch.last)
    watch.last = now
    if (watch.on) setImmediate(turn)
  }
  setImmediate(turn)
  return {
    reset: () => {
      watch.last = performance.now()
      watch.longest = 0
    },
    longest: () => Math.max(watch.longest, performance.now() - watch.last),
    stop: () => {
      watch.on = false
    },
  }
}

const yesList = (domain: string): YesList => ({ all: () => ({ [domain]: true }), allowed: () => true, allow: () => {} })

describe.skipIf(!process.env['ALEPH_PERF'])('reading another person’s node stays within its budgets (pnpm test:perf read-perf)', () => {
  let instance: ScratchInstance
  let proxy: ProxyInstance
  let ana: RemoteAuthorFixture
  const folders: string[] = []
  const folder = (): string => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aleph-remote-perf-'))
    folders.push(dir)
    return dir
  }
  const reference = (id: string): RemoteReference => ({ domain: proxy.domain, author: ana.author, id })

  beforeAll(async () => {
    ;({ instance, proxy } = await startProxiedInstance({ registration: 'open' }))
    // The list, 999 rows under it, and ten nodes beside it.
    const rows = Array.from({ length: TREE_READ_MOST - 1 }, (_, n) => ({
      id: idOf(1, n),
      content: `Entry ${n + 1}: a lantern by the orchard wall, with a second clause to give it an ordinary length`,
    }))
    const beside = Array.from({ length: HEADS }, (_, n) => ({ id: idOf(2, n), content: `Node ${n + 1}` }))
    ana = await publishAs(instance, { handle: 'ana', name: 'Ana Lima', rows: [{ id: ROOT, content: 'Invented catalogue', children: rows }, ...beside] })
  }, 300_000)

  afterAll(async () => {
    await proxy.stop()
    await instance.stop()
    for (const dir of folders) rmSync(dir, { recursive: true, force: true })
  })

  it('a tree of 1,000 blocks is read, checked and stored, and no slice after its shape check runs long', async () => {
    const cache = openTestCache()
    const watch = watchTurns()
    try {
      const reader = testReader()
      let asked = 0
      const clientOf: ClientOf = (domain) => {
        const client = reader.clientOf(domain)
        return {
          ...client,
          // The answer's parse and shape check are one piece, measured apart: the watch starts once they end.
          readTree: async (request) => {
            const answer = await client.readTree(request)
            asked = performance.now()
            watch.reset()
            return answer
          },
        }
      }
      const start = performance.now()
      const under = await readUnder(cache.db, reference(ROOT), ROOT, { ...reader, clientOf })
      const total = performance.now() - start
      const slice = watch.longest()
      expect(under.state).toBe('shown')
      expect(under.rows).toHaveLength(TREE_READ_MOST - 1)
      expect(nodeOf(cache.db, ana.author, ROOT)?.blocks).toBe(TREE_READ_MOST)
      log(`tree of ${TREE_READ_MOST} blocks: ${round(total)} ms in all, ${round(asked - start)} ms to the answer, longest slice after it ${round(slice)} ms`)
      expect(total).toBeLessThan(TREE_LINE_MS)
      expect(slice).toBeLessThan(SLICE_LINE_MS)
    } finally {
      watch.stop()
      cache.close()
    }
  }, 120_000)

  it('a head read from the cache answers in under 5 ms', async () => {
    const dir = folder()
    const make = () =>
      makeRemote({
        dir,
        clientOf: remoteClientOf(aimedFetch()),
        now: () => Date.now(),
        own: () => null,
        yes: yesList(proxy.domain),
        rowsChanged: () => {},
        changed: () => {},
      })
    const first = make()
    first.head(reference(ROOT))
    await first.idle()
    await first.close()
    const remote = make()
    try {
      const time = (): number => {
        const start = performance.now()
        const head = remote.head(reference(ROOT))
        const took = performance.now() - start
        expect(head.state).toBe('shown')
        return took
      }
      // The first look of a service opens the cache too.
      const opening = time()
      const looks = Array.from({ length: 100 }, time)
      log(`head from the cache: longest of 100 looks ${round(Math.max(...looks))} ms, the first, which opens the cache, ${round(opening)} ms`)
      expect(Math.max(...looks)).toBeLessThan(HEAD_LINE_MS)
    } finally {
      await remote.close()
    }
  }, 60_000)

  it('ten heads of one instance finish with at most four requests in flight', async () => {
    const flight = { now: 0, most: 0, sent: 0 }
    const send = aimedFetch()
    const counting: typeof fetch = async (input, init) => {
      flight.sent++
      flight.most = Math.max(flight.most, ++flight.now)
      try {
        return await send(input, init)
      } finally {
        flight.now--
      }
    }
    const remote = makeRemote({
      dir: folder(),
      clientOf: remoteClientOf(counting),
      now: () => Date.now(),
      own: () => null,
      yes: yesList(proxy.domain),
      rowsChanged: () => {},
      changed: () => {},
    })
    try {
      const start = performance.now()
      for (let n = 0; n < HEADS; n++) remote.head(reference(idOf(2, n)))
      await remote.idle()
      const total = performance.now() - start
      for (let n = 0; n < HEADS; n++) expect(remote.head(reference(idOf(2, n))).state).toBe('shown')
      log(`${HEADS} heads of one instance: ${round(total)} ms, ${flight.sent} requests, at most ${flight.most} in flight`)
      expect(flight.most).toBeLessThanOrEqual(AT_ONCE_INSTANCE)
    } finally {
      await remote.close()
    }
  }, 60_000)

  it('the shape check of the largest answer the limits allow holds the main process under 100 ms', async () => {
    const one = present(await smallestBlock(reference(ROOT)))
    const size = Buffer.byteLength(JSON.stringify(one)) + 1
    const blocks = Math.floor((ANSWER_BYTES_MOST - 100) / size)
    const text = JSON.stringify({ blocks: Array.from({ length: blocks }, () => one), truncated: false })
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(ANSWER_BYTES_MOST)
    const client = remoteClientOf(() => Promise.resolve(new Response(text, { headers: { 'content-type': 'application/json' } })))(proxy.domain)
    const watch = watchTurns()
    try {
      await new Promise((resolve) => setImmediate(resolve))
      watch.reset()
      const start = performance.now()
      const answer = await client.readTree({ params: { author: ana.author, id: ROOT }, query: { limit: String(TREE_READ_MOST) } })
      const total = performance.now() - start
      const held = watch.longest()
      expect(answer.ok && answer.value.blocks.length).toBe(blocks)
      log(`shape check of ${Buffer.byteLength(text)} bytes, ${blocks} blocks of ${size} bytes: longest hold ${round(held)} ms, ${round(total)} ms in all`)
      expect(held).toBeLessThan(SHAPE_LINE_MS)
    } finally {
      watch.stop()
    }
  }, 60_000)

  /** A block of the list as the instance serves it, with its text cut to one character: the smallest the schema passes. */
  async function smallestBlock(of: RemoteReference): Promise<SignedBlock | null> {
    const answer = await testReader()
      .clientOf(of.domain)
      .readBlock({ params: { author: of.author, id: idOf(1, 0) } })
    if (!answer.ok) return null
    const { block } = answer.value
    return {
      ...answer.value,
      block: {
        v: block.v,
        id: block.id,
        author: block.author,
        content: 'a',
        created_at: block.created_at,
        updated_at: block.updated_at,
        published_at: block.published_at,
      },
    }
  }
})

// The cache is filled with generated blocks, which no check reads: room is made from their sizes alone.

/** The bytes of one generated block, about what a row of a reading list takes. */
const BLOCK_SIZE = 1100
const AUTHORS = 6
const author = (n: number): PublicKeyHex => String(n).repeat(64)

/** Keeps a node of `blocks` generated blocks, looked at `at`. */
async function keepNode(db: Database, of: RemoteReference, blocks: number, at: number): Promise<void> {
  const reads: ReadBlock[] = Array.from({ length: blocks }, (_, i) => {
    const id = i === 0 ? of.id : `${of.id}.${i}`
    return { id, state: 'shown', signed: JSON.stringify({ block: { id, content: 'x'.repeat(BLOCK_SIZE - 80) } }), fingerprint: id }
  })
  await putBlocks(db, of, reads, at)
  putNode(db, { ...of, state: 'shown', readAt: at }, at)
}

/** Fills a cache to its limit with nodes of `blocks` blocks, the authors in turn, and answers the next place in the order looked at. */
async function fill(db: Database, blocks: number): Promise<number> {
  const node = (n: number): RemoteReference => ({ domain: 'instance.test', author: author(1 + (n % (AUTHORS - 1))), id: idOf(3, n) })
  let n = 0
  db.pragma('synchronous = OFF')
  for (; keptBytes(db) + blocks * BLOCK_SIZE <= ALL_BYTES_MOST; n++) await keepNode(db, node(n), blocks, n)
  db.pragma('synchronous = FULL')
  // A cache this size fills over months. What the fill wrote goes to disk here, so the read and the room measured after it don't pay for it.
  db.pragma('wal_checkpoint(TRUNCATE)')
  db.pragma('synchronous = NORMAL')
  return n
}

describe.skipIf(!process.env['ALEPH_PERF'])('making room in a cache at its limit of 256 MB (pnpm test:perf read-perf)', () => {
  it.each([
    ['nodes of 40 blocks', 40],
    ['nodes as large as one may be', NODE_BLOCKS_MOST],
  ])(
    'with %s, after a read of 1,000 blocks takes it over, finishes in under 50 ms',
    async (label, blocks) => {
      const cache = openTestCache()
      try {
        const nodes = await fill(cache.db, blocks)
        const keep: RemoteReference = { domain: 'instance.test', author: author(AUTHORS), id: idOf(4, 0) }
        await keepNode(cache.db, keep, TREE_READ_MOST, nodes + 1)
        const before = keptBytes(cache.db)
        expect(before).toBeGreaterThan(ALL_BYTES_MOST)
        const watch = watchTurns()
        const start = performance.now()
        await makeRoom(cache.db, { keep })
        const took = performance.now() - start
        // Logged without a line of its own: a commit that finds SQLite's log at 1,000 pages copies them into the file, and no piece splits that.
        const slice = watch.longest()
        watch.stop()
        expect(keptBytes(cache.db)).toBeLessThanOrEqual(ALL_BYTES_MOST)
        log(
          `makeRoom, ${label}: ${nodes} nodes, ${Math.round(before / 1024 / 1024)} MB kept, ${Math.round((before - keptBytes(cache.db)) / 1024)} KB dropped, ${round(took)} ms in all, longest slice ${round(slice)} ms`,
        )
        expect(took).toBeLessThan(ROOM_LINE_MS)
      } finally {
        cache.close()
      }
    },
    600_000,
  )
})

// remote.db (the N5 plan's §4.3 and §4.10): what it keeps of another person's
// node, and the limits that hold against a hostile one. The blocks are JSON in
// the signed block's shape with no real signature, since the store checks none,
// and every name, id and text is invented. After each case the counts a node and
// an author carry are compared with the blocks themselves.

import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Database } from 'better-sqlite3'
import { BLOCK_BYTES_MOST, DOCUMENT_BYTES_MOST, KEEP_DAYS, NODE_BLOCKS_MOST, NODE_BYTES_MOST, PUBLISH_UNIT_MS } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lineEnded } from '../published/units.js'
import {
  authorOf,
  blockOf,
  childrenOf,
  dropNodeText,
  dropUnasked,
  keptBytes,
  makeRoom,
  nodeOf,
  openRemoteDb,
  putAuthor,
  putBlocks,
  putNode,
  putRemoval,
  removalOf,
  touchNode,
  type KeptAuthor,
  type ReadBlock,
} from './store.js'

const ANA = 'a'.repeat(64)
const BEA = 'b'.repeat(64)
const DAY = 24 * 60 * 60_000
const node = (id: string, author = ANA) => ({ domain: 'aleph.example', author, id })

/** A block that passed its check, listing `children`, padded to `bytes` bytes when they are given. */
function shown(id: string, { children, text = id, bytes }: { children?: string[]; text?: string; bytes?: number } = {}): ReadBlock & { state: 'shown' } {
  const block = (content: string): string => JSON.stringify({ block: { id, content, ...(children ? { children } : {}) }, sig: 'invented' })
  const signed = bytes === undefined ? block(text) : block('x'.repeat(bytes - Buffer.byteLength(block(''))))
  return { id, state: 'shown', signed, fingerprint: `of-${id}` }
}

const size = (block: { signed: string }): number => Buffer.byteLength(block.signed)
const ids = (blocks: Array<{ id: string }>): string[] => blocks.map((block) => block.id)

/** Every count the cache carries agrees with its blocks, and every block is kept by a node. */
function expectSums(on: Database): void {
  const all = (sql: string): unknown[] => on.prepare(sql).all()
  expect(all('SELECT author, bytes FROM totals WHERE bytes <> 0 ORDER BY author')).toEqual(
    all('SELECT author, sum(size) AS bytes FROM blocks GROUP BY author HAVING sum(size) <> 0 ORDER BY author'),
  )
  expect(
    all(`SELECT n.id FROM nodes n WHERE
      n.blocks <> (SELECT count(*) FROM members m WHERE m.author = n.author AND m.node = n.id) OR
      n.bytes <> (SELECT coalesce(sum(b.size), 0) FROM members m JOIN blocks b ON b.author = m.author AND b.id = m.block
                  WHERE m.author = n.author AND m.node = n.id)`),
  ).toEqual([])
  expect(all('SELECT id FROM blocks b WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.author = b.author AND m.block = b.id)')).toEqual([])
  expect(all('SELECT block FROM members m WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE b.author = m.author AND b.id = m.block)')).toEqual([])
}

/** A clock that jumps a whole piece at each reading, so that every item of a write is a piece of its own. */
function everyItemAPiece(): void {
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += PUBLISH_UNIT_MS))
}

/** The next turn of the event loop. */
const turn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aleph-remote-'))
  db = openRemoteDb(dir)
})

afterEach(() => {
  vi.restoreAllMocks()
  expectSums(db)
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('remote.db', () => {
  it('is made at the first open and never before, and a second open keeps it', async () => {
    const folder = path.join(dir, 'workspace')
    expect(existsSync(path.join(folder, 'remote.db'))).toBe(false)

    const first = openRemoteDb(folder)
    expect(existsSync(path.join(folder, 'remote.db'))).toBe(true)
    await putBlocks(first, node('list'), [shown('list')], 1)
    first.close()

    const second = openRemoteDb(folder)
    expect(second.pragma('user_version', { simple: true })).toBe(1)
    expect(blockOf(second, ANA, 'list')?.state).toBe('shown')
    second.close()
  })

  it('keeps a block and gives it back byte for byte', async () => {
    const signed = '{ "sig":"invented",\n  "block": {"content":"Café, 読書 \\u202e","id":"list","mood":"calm"} }'

    expect(await putBlocks(db, node('list'), [{ id: 'list', state: 'shown', signed, fingerprint: 'of-list' }], 7)).toEqual({ kept: 1, full: false })

    expect(blockOf(db, ANA, 'list')).toEqual({ id: 'list', signed, fingerprint: 'of-list', state: 'shown', readAt: 7 })
    expect(keptBytes(db, ANA)).toBe(Buffer.byteLength(signed))
    expect(blockOf(db, BEA, 'list')).toBeNull()
  })

  it('gives the kept rows under a block in the order it lists them', async () => {
    const list = shown('list', { children: ['two', 'one', 'unread'] })
    await putBlocks(db, node('list'), [list, shown('one'), shown('two')], 1)

    expect(ids(childrenOf(db, ANA, 'list'))).toEqual(['two', 'one'])
    expect(childrenOf(db, ANA, 'one')).toEqual([])
    expect(childrenOf(db, ANA, 'unread')).toEqual([])
  })

  it('keeps the verdict alone of a block that did not pass its check', async () => {
    await putBlocks(db, node('list'), [shown('list', { children: ['book'] }), shown('book', { text: 'as it was' })], 1)

    expect(await putBlocks(db, node('list'), [{ id: 'book', state: 'unchecked' }], 2)).toEqual({ kept: 0, full: false })

    expect(blockOf(db, ANA, 'book')).toEqual({ id: 'book', signed: null, fingerprint: null, state: 'unchecked', readAt: 2 })
    expect(keptBytes(db, ANA)).toBe(size(shown('list', { children: ['book'] })))
  })

  it('refuses the bytes of a block of 300 KB and keeps its neighbours whole', async () => {
    const heavy = shown('heavy', { bytes: 300 * 1024 })
    const largest = shown('largest', { bytes: BLOCK_BYTES_MOST })
    const blocks = [shown('list', { children: ['before', 'heavy', 'largest'] }), shown('before'), heavy, largest]

    expect(await putBlocks(db, node('list'), blocks, 1)).toEqual({ kept: 3, full: false })

    expect(childrenOf(db, ANA, 'list').map((row) => [row.id, row.state, row.signed === null])).toEqual([
      ['before', 'shown', false],
      ['heavy', 'too-large', true],
      ['largest', 'shown', false],
    ])
  })

  it(`stops keeping for a node at ${String(NODE_BLOCKS_MOST)} blocks, and still brings the ones it holds up to date`, async () => {
    const rows = Array.from({ length: NODE_BLOCKS_MOST + 1 }, (_, n) => `row${String(n)}`)
    const blocks = [shown('list', { children: rows }), ...rows.map((id) => shown(id))]

    expect(await putBlocks(db, node('list'), blocks, 1)).toEqual({ kept: NODE_BLOCKS_MOST, full: true })

    expect(nodeOf(db, ANA, 'list')?.blocks).toBe(NODE_BLOCKS_MOST)
    expect(blockOf(db, ANA, `row${String(NODE_BLOCKS_MOST - 1)}`)).toBeNull()

    expect(await putBlocks(db, node('list'), [shown('row0', { text: 'renamed' })], 2)).toEqual({ kept: 1, full: false })
    expect(blockOf(db, ANA, 'row0')?.signed).toContain('renamed')
  })

  it('stops keeping for a node at 8 MB, a block grown past it included', async () => {
    const rows = Array.from({ length: 40 }, (_, n) => `row${String(n)}`)
    const blocks = [shown('list', { children: rows }), ...rows.map((id) => shown(id, { bytes: 250 * 1024 }))]

    const { kept, full } = await putBlocks(db, node('list'), blocks, 1)

    expect(full).toBe(true)
    expect(kept).toBe(33)
    expect(nodeOf(db, ANA, 'list')?.bytes).toBeLessThanOrEqual(NODE_BYTES_MOST)
    expect(keptBytes(db)).toBe(nodeOf(db, ANA, 'list')?.bytes)

    // A small row that fits takes the room left, and served again far larger it no longer does.
    await putBlocks(db, node('small'), [shown('small', { children: ['grows'] }), shown('grows')], 2)
    await putBlocks(db, node('list'), [shown('grows')], 3)
    expect(await putBlocks(db, node('list'), [shown('grows', { bytes: 250 * 1024 })], 4)).toEqual({ kept: 0, full: true })
    expect(nodeOf(db, ANA, 'list')?.bytes).toBeLessThanOrEqual(NODE_BYTES_MOST)
    expect(nodeOf(db, ANA, 'small')?.bytes).toBeGreaterThan(250 * 1024)
  })

  it('counts a block two nodes keep once for its author and in full for each node', async () => {
    const list = shown('list', { children: ['book'] })
    const book = shown('book')
    await putBlocks(db, node('list'), [list, book], 1)
    await putBlocks(db, node('book'), [book], 2)

    expect(keptBytes(db, ANA)).toBe(size(list) + size(book))
    expect(nodeOf(db, ANA, 'list')?.bytes).toBe(size(list) + size(book))
    expect(nodeOf(db, ANA, 'book')?.bytes).toBe(size(book))

    const renamed = shown('book', { text: 'a longer title' })
    await putBlocks(db, node('book'), [renamed], 3)

    expect(nodeOf(db, ANA, 'list')?.bytes).toBe(size(list) + size(renamed))
  })

  it('lets go of the rows an author took away, for each node that kept them', async () => {
    const tree = [shown('list', { children: ['shelf', 'kept'] }), shown('shelf', { children: ['book'] }), shown('book'), shown('kept')]
    await putBlocks(db, node('list'), tree, 1)
    await putBlocks(db, node('shelf'), tree.slice(1, 3), 1)

    await putBlocks(db, node('list'), [shown('list', { children: ['kept'] })], 2)

    // The second node still reaches the shelf and its book.
    expect(nodeOf(db, ANA, 'list')?.blocks).toBe(2)
    expect(blockOf(db, ANA, 'book')).not.toBeNull()

    await putBlocks(db, node('shelf'), [shown('shelf')], 3)

    expect(nodeOf(db, ANA, 'shelf')?.blocks).toBe(1)
    expect(blockOf(db, ANA, 'book')).toBeNull()

    // A root that no longer passes its check lists no row, so the node lets go of every one.
    await putBlocks(db, node('list'), [{ id: 'list', state: 'removed' }], 4)

    expect(nodeOf(db, ANA, 'list')).toMatchObject({ blocks: 1, bytes: 0 })
    expect(blockOf(db, ANA, 'kept')).toBeNull()
  })

  it('keeps what a read found of a node, and the dates a later read leaves out', async () => {
    putNode(db, { ...node('list'), state: 'shown', readAt: 10, treeReadAt: 11 }, 10)
    putNode(db, { ...node('list'), domain: 'second.example', state: 'unreachable' }, 20)

    expect(nodeOf(db, ANA, 'list')).toEqual({
      author: ANA,
      id: 'list',
      domain: 'second.example',
      state: 'unreachable',
      readAt: 10,
      since: null,
      treeReadAt: 11,
      lookedAt: 10,
      blocks: 0,
      bytes: 0,
    })

    putNode(db, { ...node('list'), state: 'unpublished', readAt: 30, since: '2026-12-24T10:00:00Z' }, 30)
    touchNode(db, ANA, 'list', 40)
    expect(nodeOf(db, ANA, 'list')).toMatchObject({ state: 'unpublished', since: '2026-12-24T10:00:00Z', readAt: 30, lookedAt: 40 })

    // A block read for a node already kept leaves what was found of it.
    await putBlocks(db, node('list'), [shown('list')], 50)
    expect(nodeOf(db, ANA, 'list')).toMatchObject({ state: 'unpublished', lookedAt: 40, blocks: 1 })
    expect(nodeOf(db, ANA, 'other')).toBeNull()
  })

  it('keeps an author, and leaves out a document over 16 KB with what it vouches for', () => {
    const ana: KeptAuthor = {
      author: ANA,
      domain: 'aleph.example',
      handle: 'ana',
      name: 'Ana Lima',
      claim: '{"claim":1}',
      card: '{"card":1}',
      release: null,
      movedTo: null,
      readAt: 5,
    }
    putAuthor(db, ana)
    expect(authorOf(db, ANA)).toEqual(ana)

    const long = 'x'.repeat(DOCUMENT_BYTES_MOST + 1)
    putAuthor(db, { ...ana, card: long, release: long, movedTo: 'second.example' })
    expect(authorOf(db, ANA)).toEqual({ ...ana, name: null, card: null, movedTo: 'second.example' })

    putAuthor(db, { ...ana, claim: long })
    expect(authorOf(db, ANA)).toEqual({ ...ana, handle: null, claim: null })
    expect(authorOf(db, BEA)).toBeNull()
  })

  it('keeps a removal once it has one, whatever a later answer says', () => {
    const signer = { person: ANA, device: 'd'.repeat(64) }
    expect(removalOf(db, ANA, signer.device)).toBeNull()

    putRemoval(db, signer, null, 1)
    expect(removalOf(db, ANA, signer.device)).toEqual({ removal: null, readAt: 1 })

    putRemoval(db, signer, '{"removal":1}', 2)
    putRemoval(db, signer, null, 3)
    expect(removalOf(db, ANA, signer.device)).toEqual({ removal: '{"removal":1}', readAt: 3 })
  })

  it('forgets the text of a withdrawn node at once, keeps the node with its state, and keeps a block another node holds', async () => {
    await putBlocks(db, node('list'), [shown('list', { children: ['book'] }), shown('book', { children: ['note'] }), shown('note')], 1)
    await putBlocks(db, node('book'), [shown('book', { children: ['note'] }), shown('note'), shown('loose')], 2)
    putNode(db, { ...node('book'), state: 'unpublished', since: '2026-12-24T10:00:00Z', readAt: 3 }, 3)

    await dropNodeText(db, ANA, 'book')

    expect(nodeOf(db, ANA, 'book')).toMatchObject({ state: 'unpublished', since: '2026-12-24T10:00:00Z', readAt: 3, blocks: 0, bytes: 0 })
    // The list still keeps the book and its note until its own next read, and the block only the book kept is gone.
    expect(blockOf(db, ANA, 'book')?.signed).not.toBeNull()
    expect(blockOf(db, ANA, 'note')?.signed).not.toBeNull()
    expect(blockOf(db, ANA, 'loose')).toBeNull()
    expect(keptBytes(db, ANA)).toBe(nodeOf(db, ANA, 'list')?.bytes)

    // A node a read found again before the drop had its turn keeps what the read brought.
    putNode(db, { ...node('list'), state: 'shown', readAt: 4 }, 4)
    await dropNodeText(db, ANA, 'list')
    expect(blockOf(db, ANA, 'book')).not.toBeNull()

    putNode(db, { ...node('list'), state: 'taken-down', readAt: 5 }, 5)
    await dropNodeText(db, ANA, 'list')

    expect(blockOf(db, ANA, 'book')).toBeNull()
    expect(keptBytes(db, ANA)).toBe(0)
    expect(nodeOf(db, ANA, 'list')).toMatchObject({ blocks: 0, bytes: 0 })
  })
})

describe('making room in remote.db', () => {
  const each = 1000
  /** A node of one block of 1,000 bytes, last looked at `at`. */
  const look = async (id: string, at: number, author = ANA): Promise<void> => {
    await putBlocks(db, node(id, author), [shown(id, { bytes: each })], at)
  }
  const nodes = (): string[] => db.prepare('SELECT id FROM nodes ORDER BY id').pluck().all() as string[]

  it('takes an author’s node looked at longest ago until they are within their share, and never the one being read', async () => {
    await look('oldest', 1)
    await look('older', 2)
    await look('newer', 3)
    await look('hers', 0, BEA)
    touchNode(db, ANA, 'oldest', 4)

    await makeRoom(db, { keep: node('older'), authorMost: 2 * each })

    // `older` is now the one looked at longest ago, and it is the one being read.
    expect(nodes()).toEqual(['hers', 'older', 'oldest'])
    expect(keptBytes(db, ANA)).toBe(2 * each)
    expect(blockOf(db, ANA, 'newer')).toBeNull()

    await makeRoom(db, { keep: node('older'), authorMost: 0 })
    expect(nodes()).toEqual(['hers', 'older'])
  })

  it('takes the node looked at longest ago, whoever wrote it, until everything is within its limit', async () => {
    await look('one', 1, BEA)
    await look('two', 2)
    await look('three', 3, BEA)
    await look('four', 4)
    putAuthor(db, { author: BEA, domain: 'aleph.example', handle: 'bea', name: null, claim: null, card: null, release: null, movedTo: null, readAt: 1 })

    await makeRoom(db, { keep: node('one', BEA), allMost: 2 * each })

    expect(nodes()).toEqual(['four', 'one'])
    expect(keptBytes(db)).toBe(2 * each)
    expect(authorOf(db, BEA)).not.toBeNull()

    await makeRoom(db, { keep: node('four'), allMost: each })

    // Nothing of Bea's is left, so what vouched for her goes too.
    expect(nodes()).toEqual(['four'])
    expect(keptBytes(db, BEA)).toBe(0)
    expect(authorOf(db, BEA)).toBeNull()
  })

  it('takes with a node only the blocks no other node keeps', async () => {
    const book = shown('book', { bytes: each })
    await putBlocks(db, node('list'), [shown('list', { children: ['book'], bytes: each }), book], 1)
    await putBlocks(db, node('book'), [book], 2)

    await makeRoom(db, { keep: node('book'), authorMost: each })

    expect(nodes()).toEqual(['book'])
    expect(blockOf(db, ANA, 'book')).not.toBeNull()
    expect(blockOf(db, ANA, 'list')).toBeNull()
  })

  it(`drops a node nobody looked at in ${String(KEEP_DAYS)} days, and keeps a block a second node reaches`, async () => {
    const now = 200 * DAY
    const before = now - KEEP_DAYS * DAY
    const book = shown('book')
    await putBlocks(db, node('list'), [shown('list', { children: ['book', 'only'] }), book, shown('only')], before - 1)
    await putBlocks(db, node('book'), [book], before)

    await dropUnasked(db, before)

    expect(nodes()).toEqual(['book'])
    expect(blockOf(db, ANA, 'book')).not.toBeNull()
    expect(blockOf(db, ANA, 'only')).toBeNull()
    expect(keptBytes(db)).toBe(size(book))
  })

  it('drops in pieces, keeping a node looked at between two of them, and stops when the cache closes', async () => {
    for (let n = 0; n < 3; n++) await look(`node${String(n)}`, n)
    everyItemAPiece()

    const dropping = dropUnasked(db, 10)
    while (nodes().length === 3) await turn()
    expect(nodes()).toEqual(['node1', 'node2'])
    touchNode(db, ANA, 'node2', 20)
    await dropping
    expect(nodes()).toEqual(['node2'])

    const other = openRemoteDb(path.join(dir, 'workspace'))
    await putBlocks(other, node('one'), [shown('one')], 1)
    await putBlocks(other, node('two'), [shown('two')], 1)
    const closing = dropUnasked(other, 10)
    await lineEnded(other)
    expect(nodeOf(other, ANA, 'two')).not.toBeNull()
    other.close()
    await expect(closing).resolves.toBeUndefined()
  })
})

describe('writing remote.db in pieces', () => {
  /** A list of `rows` rows, `row0` first. */
  const tree = (rows: number, text?: string): ReadBlock[] => {
    const listed = Array.from({ length: rows }, (_, n) => `row${String(n)}`)
    return [shown('list', { children: listed }), ...listed.map((id) => shown(id, text === undefined ? {} : { text }))]
  }

  /** Runs `write` with the sums checked at each turn of the event loop, and answers how many blocks were kept at each. */
  async function watched(write: Promise<unknown>): Promise<number[]> {
    const counts: number[] = []
    const writing = { on: true }
    const done = write.finally(() => {
      writing.on = false
    })
    while (writing.on) {
      expectSums(db)
      counts.push(db.prepare('SELECT count(*) FROM blocks').pluck().get() as number)
      await turn()
    }
    await done
    return counts
  }

  it('agrees with its counts after every block of a read, and after every drop of a long node', async () => {
    everyItemAPiece()
    await putBlocks(db, node('row1'), [shown('row1')], 1)

    const stored = await watched(putBlocks(db, node('list'), tree(12), 2))
    // Every block was a piece of its own: each count was seen.
    expect(new Set(stored).size).toBeGreaterThanOrEqual(12)

    // Every row grown, then all but one taken away, which the second node still keeps.
    await watched(putBlocks(db, node('list'), tree(12, 'a longer line than before'), 3))
    await watched(putBlocks(db, node('list'), [shown('list', { children: ['row0'] })], 4))
    expect(nodeOf(db, ANA, 'list')?.blocks).toBe(2)
    expect(blockOf(db, ANA, 'row1')).not.toBeNull()

    await watched(putBlocks(db, node('list'), tree(900), 5))
    const dropped = await watched(makeRoom(db, { keep: node('row1'), authorMost: 1000 }))
    // 901 blocks go a few hundred ids at a time.
    expect(new Set(dropped).size).toBeGreaterThanOrEqual(4)
    expect(nodeOf(db, ANA, 'list')).toBeNull()
  })

  it('runs writes asked for together one after the other', async () => {
    everyItemAPiece()
    const withdrawn = tree(6)
    await putBlocks(db, node('list'), withdrawn, 1)
    putNode(db, { ...node('list'), state: 'unpublished', readAt: 2 }, 2)

    const dropping = dropNodeText(db, ANA, 'list')
    const reading = putBlocks(db, node('list'), withdrawn, 3)
    await watched(Promise.all([dropping, reading]))

    // The read came second, so what it brought stands whole.
    expect(await reading).toEqual({ kept: 7, full: false })
    expect(nodeOf(db, ANA, 'list')?.blocks).toBe(7)
  })

  it('opens whole after a stop between two pieces, and finishes the drop of a withdrawn node’s text', async () => {
    const folder = path.join(dir, 'workspace')
    everyItemAPiece()
    const count = (on: Database): number => nodeOf(on, ANA, 'list')?.blocks ?? 0
    /** Runs `write` until the blocks kept pass `reached`, and closes the cache there, as a stop does. */
    const stopped = async (on: Database, write: Promise<unknown>, reached: (blocks: number) => boolean): Promise<void> => {
      const ended = write.catch((error: unknown) => error)
      while (!reached(count(on))) await turn()
      on.close()
      expect(String(await ended)).toContain('not open')
    }

    const first = openRemoteDb(folder)
    await stopped(first, putBlocks(first, node('list'), tree(600), 1), (blocks) => blocks >= 300)

    const second = openRemoteDb(folder)
    expectSums(second)
    expect(count(second)).toBeGreaterThanOrEqual(300)
    expect(count(second)).toBeLessThan(601)
    // Its rows never counted as read, so the next look reads them again.
    expect(nodeOf(second, ANA, 'list')).toMatchObject({ state: 'reading', treeReadAt: null })
    await putBlocks(second, node('list'), tree(600), 2)
    putNode(second, { ...node('list'), state: 'unpublished', readAt: 3 }, 3)
    await stopped(second, dropNodeText(second, ANA, 'list'), (blocks) => blocks < 601)

    const third = openRemoteDb(folder)
    expectSums(third)
    expect(count(third)).toBeGreaterThan(0)
    await dropUnasked(third, 0)
    expectSums(third)
    expect(nodeOf(third, ANA, 'list')).toMatchObject({ state: 'unpublished', blocks: 0, bytes: 0 })
    expect(keptBytes(third)).toBe(0)
    third.close()
  })
})

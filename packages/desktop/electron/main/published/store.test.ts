// published.db (the N4 plan's §4.3): each table's writes read back, and a second
// open keeps them. Every id and key is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Database } from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTurn } from '../org-sync/snapshot-computed.js'
import {
  dropJournal,
  dropReceipts,
  dropRoot,
  openPublishedDb,
  putReceipts,
  putRoot,
  readAllMembers,
  readJournal,
  readMembers,
  readReceipts,
  readReceiptsAt,
  readRoot,
  readRoots,
  replaceReceipts,
  rootsHolding,
  setFirstMembers,
  setJournalIds,
  setMembers,
  setRootState,
  startJournal,
  type Receipt,
  type Root,
} from './store.js'

const ANA = { domain: 'aleph.example', author: 'a'.repeat(64) }
const BEA = { domain: 'aleph.example', author: 'b'.repeat(64) }
const receipt = (id: string, more: Partial<Receipt> = {}): Receipt => ({
  id,
  fingerprint: `of-${id}`,
  publishedAt: '2026-03-18T10:00:00Z',
  updatedAt: '2026-03-17T09:00:00Z',
  device: 'd'.repeat(64),
  withheld: false,
  takenDown: null,
  ...more,
})
const list: Root = { ...ANA, root: 'list', title: 'Reading list', state: 'in-step', publishedAt: '2026-03-18T10:00:00Z', checkedAt: 7 }

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aleph-published-'))
  db = openPublishedDb(dir)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('published.db', () => {
  it('keeps receipts for each owner', async () => {
    await putReceipts(db, ANA, [receipt('one'), receipt('two', { withheld: true })])
    await putReceipts(db, BEA, [receipt('one', { fingerprint: 'hers' })])
    await putReceipts(db, ANA, [receipt('one', { fingerprint: 'later' })])

    expect(await readReceipts(db, ANA)).toEqual(
      new Map([
        ['one', receipt('one', { fingerprint: 'later' })],
        ['two', receipt('two', { withheld: true })],
      ]),
    )

    await dropReceipts(db, ANA, ['two'])
    expect([...(await readReceipts(db, ANA)).keys()]).toEqual(['one'])

    await replaceReceipts(db, ANA, [receipt('three')])
    expect([...(await readReceipts(db, ANA)).keys()]).toEqual(['three'])
    expect((await readReceipts(db, BEA)).get('one')?.fingerprint).toBe('hers')
  })

  it('keeps which blocks went public with which node', async () => {
    await setMembers(db, 'list', ['list', 'book', 'book'])
    await setMembers(db, 'shelf', ['shelf', 'book'])

    expect(readMembers(db, 'list')).toEqual(['book', 'list'])
    expect(readAllMembers(db).sort()).toEqual(['book', 'list', 'shelf'])
    putRoot(db, list)
    putRoot(db, { ...list, root: 'shelf', title: 'Shelf' })
    expect(rootsHolding(db, ANA, 'book').sort()).toEqual(['list', 'shelf'])

    await setMembers(db, 'list', ['list'])
    expect(rootsHolding(db, ANA, 'book')).toEqual(['shelf'])
  })

  it('counts only the nodes published on the same instance by the same author as holding a block', async () => {
    await setMembers(db, 'list', ['list', 'book'])
    await setMembers(db, 'shelf', ['shelf', 'book'])
    await setMembers(db, 'hers', ['hers', 'book'])
    putRoot(db, list)
    putRoot(db, { ...list, root: 'shelf', domain: 'second.example', title: 'Shelf' })
    putRoot(db, { ...list, ...BEA, root: 'hers', title: 'Hers' })

    expect(rootsHolding(db, ANA, 'book')).toEqual(['list'])
    expect(rootsHolding(db, { ...ANA, domain: 'second.example' }, 'book')).toEqual(['shelf'])
    expect(rootsHolding(db, BEA, 'book')).toEqual(['hers'])
  })

  it('keeps each published node, and forgets it with its members', async () => {
    putRoot(db, list)
    putRoot(db, { ...list, root: 'shelf', state: 'unknown', publishedAt: null, checkedAt: null })
    await setMembers(db, 'list', ['list'])
    setRootState(db, 'list', 'changed')

    expect(readRoot(db, 'list')).toEqual({ ...list, state: 'changed' })
    expect(readRoots(db).map((r) => r.root)).toEqual(['list', 'shelf'])

    await dropRoot(db, 'list')
    expect(readRoot(db, 'list')).toBeNull()
    expect(readMembers(db, 'list')).toEqual([])
  })

  it('writes a long list in units, each committed before the turn goes back', async () => {
    const many = Array.from({ length: 40_000 }, (_, n) => receipt(`r${n}`))

    const writing = putReceipts(db, ANA, many)
    await nextTurn()
    const midway = db.prepare('SELECT count(*) FROM receipts').pluck().get() as number
    await writing

    expect(midway).toBeGreaterThan(0)
    expect(midway).toBeLessThan(many.length)
    expect((await readReceipts(db, ANA)).size).toBe(many.length)
    expect([...(await readReceiptsAt(db, ANA, ['r7', 'r39999', 'missing'])).keys()].sort()).toEqual(['r39999', 'r7'])
  })

  it('adds a node’s new members before it drops the ones it no longer holds, so between two units it holds all of either', async () => {
    const before = Array.from({ length: 20_000 }, (_, n) => `before${n}`)
    const after = Array.from({ length: 20_000 }, (_, n) => `after${n}`)
    await setMembers(db, 'list', before)

    const broken: number[] = []
    const writes = { done: false }
    const writing = setMembers(db, 'list', after).then(() => {
      writes.done = true
    })
    while (!writes.done) {
      const held = new Set(readMembers(db, 'list'))
      if (!before.every((id) => held.has(id)) && !after.every((id) => held.has(id))) broken.push(held.size)
      await nextTurn()
    }
    await writing

    expect(broken).toEqual([])
    expect(readMembers(db, 'list').sort()).toEqual([...after].sort())
  })

  it('runs two writes of the cache one after the other, in the order they were asked for, however many units each takes', async () => {
    const first = Array.from({ length: 20_000 }, (_, n) => `first${n}`)
    const second = Array.from({ length: 20_000 }, (_, n) => `second${n}`)
    await setMembers(db, 'list', ['kept'])

    // The keeper's write and a publish's, started in the same turn: each reads what the node holds as its own turn begins.
    await Promise.all([setMembers(db, 'list', first), setMembers(db, 'list', second)])

    expect(readMembers(db, 'list').sort()).toEqual([...second].sort())
  })

  it('gives a node its first members only when it still exists and holds none at the write’s turn', async () => {
    putRoot(db, list)
    const ids = Array.from({ length: 20_000 }, (_, n) => `row${n}`)

    // A publish's members written first: the keeper's older read writes nothing over them.
    const [, over] = await Promise.all([setMembers(db, 'list', ['list', 'row1']), setFirstMembers(db, 'list', ids)])
    expect(over).toBe(false)
    expect(readMembers(db, 'list').sort()).toEqual(['list', 'row1'])

    // An unpublish ran first: the node is gone, and the keeper's write leaves no members behind it.
    const [, gone] = await Promise.all([dropRoot(db, 'list'), setFirstMembers(db, 'list', ids)])
    expect(gone).toBe(false)
    expect(readMembers(db, 'list')).toEqual([])

    putRoot(db, list)
    expect(await setFirstMembers(db, 'list', ids)).toBe(true)
    expect(readMembers(db, 'list')).toHaveLength(ids.length)
  })

  it('keeps the journal of a call until it is dropped', () => {
    const call = { ...ANA, root: 'list', kind: 'publish' as const, startedAt: 7 }
    const seq = startJournal(db, call)
    expect(readJournal(db)).toEqual([{ ...call, seq, ids: [] }])

    setJournalIds(db, seq, ['book', 'note'])
    expect(readJournal(db)[0]?.ids).toEqual(['book', 'note'])

    dropJournal(db, seq)
    expect(readJournal(db)).toEqual([])
  })

  it('migrates nothing at a second open', () => {
    putRoot(db, list)
    db.close()

    db = openPublishedDb(dir)

    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(readRoot(db, 'list')).toEqual(list)
  })
})

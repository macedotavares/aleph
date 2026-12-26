// published.db (the N4 plan's §4.3): each table's writes read back, and a second
// open keeps them. Every id and key is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Database } from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
  readRoot,
  readRoots,
  replaceReceipts,
  rootsHolding,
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
  it('keeps receipts for each owner', () => {
    putReceipts(db, ANA, [receipt('one'), receipt('two', { withheld: true })])
    putReceipts(db, BEA, [receipt('one', { fingerprint: 'hers' })])
    putReceipts(db, ANA, [receipt('one', { fingerprint: 'later' })])

    expect(readReceipts(db, ANA)).toEqual(
      new Map([
        ['one', receipt('one', { fingerprint: 'later' })],
        ['two', receipt('two', { withheld: true })],
      ]),
    )

    dropReceipts(db, ANA, ['two'])
    expect([...readReceipts(db, ANA).keys()]).toEqual(['one'])

    replaceReceipts(db, ANA, [receipt('three')])
    expect([...readReceipts(db, ANA).keys()]).toEqual(['three'])
    expect(readReceipts(db, BEA).get('one')?.fingerprint).toBe('hers')
  })

  it('keeps which blocks went public with which node', () => {
    setMembers(db, 'list', ['list', 'book', 'book'])
    setMembers(db, 'shelf', ['shelf', 'book'])

    expect(readMembers(db, 'list')).toEqual(['book', 'list'])
    expect(readAllMembers(db).sort()).toEqual(['book', 'list', 'shelf'])
    putRoot(db, list)
    putRoot(db, { ...list, root: 'shelf', title: 'Shelf' })
    expect(rootsHolding(db, ANA, 'book').sort()).toEqual(['list', 'shelf'])

    setMembers(db, 'list', ['list'])
    expect(rootsHolding(db, ANA, 'book')).toEqual(['shelf'])
  })

  it('counts only the nodes published on the same instance by the same author as holding a block', () => {
    setMembers(db, 'list', ['list', 'book'])
    setMembers(db, 'shelf', ['shelf', 'book'])
    setMembers(db, 'hers', ['hers', 'book'])
    putRoot(db, list)
    putRoot(db, { ...list, root: 'shelf', domain: 'second.example', title: 'Shelf' })
    putRoot(db, { ...list, ...BEA, root: 'hers', title: 'Hers' })

    expect(rootsHolding(db, ANA, 'book')).toEqual(['list'])
    expect(rootsHolding(db, { ...ANA, domain: 'second.example' }, 'book')).toEqual(['shelf'])
    expect(rootsHolding(db, BEA, 'book')).toEqual(['hers'])
  })

  it('keeps each published node, and forgets it with its members', () => {
    putRoot(db, list)
    putRoot(db, { ...list, root: 'shelf', state: 'unknown', publishedAt: null, checkedAt: null })
    setMembers(db, 'list', ['list'])
    setRootState(db, 'list', 'changed')

    expect(readRoot(db, 'list')).toEqual({ ...list, state: 'changed' })
    expect(readRoots(db).map((r) => r.root)).toEqual(['list', 'shelf'])

    dropRoot(db, 'list')
    expect(readRoot(db, 'list')).toBeNull()
    expect(readMembers(db, 'list')).toEqual([])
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

    expect(db.pragma('user_version', { simple: true })).toBe(1)
    expect(readRoot(db, 'list')).toEqual(list)
  })
})

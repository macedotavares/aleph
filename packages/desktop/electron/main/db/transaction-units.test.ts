// A transaction's unit (`./transaction-units.ts`): one object from a write
// transaction's start to its end, none outside one, and a new one for the
// next transaction, so an answer kept by it never outlives the snapshot it
// was read from.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import BetterSqlite, { type Database } from 'better-sqlite3'
import { DB_FILENAME, openDatabase } from './index.js'
import { forgetShared, sharedAmong, sharedNodeOf, sharesAny } from './shared-rows.js'
import { holdUnit, unitOf } from './transaction-units.js'

const NODE = '019b5a10-0000-7000-8000-00000000b001'
const ROW = '019b5a10-0000-7000-8000-00000000b002'
const OTHER = '019b5a10-0000-7000-8000-00000000b003'

let dir: string
let db: Database
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-transaction-units-'))
  db = openDatabase(dir)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const share = (on: Database, block: string): void => {
  on.prepare('INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?)').run(block, NODE)
}

describe('a transaction as a unit', () => {
  it('is one object through a transaction and the transactions nested in it, and none outside', () => {
    expect(unitOf(db)).toBeNull()
    const seen: Array<object | null> = []
    db.transaction(() => {
      seen.push(unitOf(db))
      db.transaction(() => seen.push(unitOf(db)))()
      seen.push(unitOf(db))
    })()
    expect(seen[0]).not.toBeNull()
    expect(seen[1]).toBe(seen[0])
    expect(seen[2]).toBe(seen[0])
    expect(unitOf(db)).toBeNull()
  })

  it('is another object for the next transaction, and gone after one that throws', () => {
    const first = db.transaction(() => unitOf(db))()
    const second = db.transaction(() => unitOf(db))()
    expect(second).not.toBeNull()
    expect(second).not.toBe(first)
    expect(() =>
      db.transaction(() => {
        throw new Error('refused')
      })(),
    ).toThrow('refused')
    expect(unitOf(db)).toBeNull()
    expect(db.inTransaction).toBe(false)
  })

  it('keeps what the callback is given and what it answers, in each form of the transaction', () => {
    const add = db.transaction((a: number, b: number) => a + b)
    expect(add(2, 3)).toBe(5)
    expect(add.immediate(2, 3)).toBe(5)
    expect(add.deferred(2, 3)).toBe(5)
    expect(add.exclusive(2, 3)).toBe(5)
  })

  it('is held by hand over a transaction begun with BEGIN, and let go once', () => {
    db.exec('BEGIN IMMEDIATE')
    expect(unitOf(db)).toBeNull()
    const letGo = holdUnit(db)
    const held = unitOf(db)
    expect(held).not.toBeNull()
    expect(db.transaction(() => unitOf(db))()).toBe(held)
    letGo()
    letGo()
    expect(unitOf(db)).toBeNull()
    db.exec('COMMIT')
    // A unit left held past its transaction's end names no transaction.
    const left = holdUnit(db)
    expect(unitOf(db)).toBeNull()
    left()
  })

  it('counts nothing on a connection it was not asked to', () => {
    const plain = new BetterSqlite(':memory:')
    try {
      expect(plain.transaction(() => unitOf(plain))()).toBeNull()
      holdUnit(plain)()
    } finally {
      plain.close()
    }
  })
})

describe('what a transaction keeps of the shared blocks', () => {
  it('reads again in each transaction, so a node another connection shares between two is seen by the second', () => {
    const other = new BetterSqlite(join(dir, DB_FILENAME))
    try {
      expect(db.transaction(() => sharesAny(db))()).toBe(false)
      share(other, ROW)
      expect(db.transaction(() => [sharesAny(db), sharedNodeOf(db, ROW)])()).toEqual([true, NODE])
    } finally {
      other.close()
    }
  })

  it('keeps nothing outside a transaction: each question reads the table', () => {
    expect(sharesAny(db)).toBe(false)
    share(db, ROW)
    expect(sharesAny(db)).toBe(true)
    expect(sharedNodeOf(db, ROW)).toBe(NODE)
    db.prepare('DELETE FROM shared_blocks').run()
    expect(sharedNodeOf(db, ROW)).toBeNull()
    expect(sharesAny(db)).toBe(false)
  })

  it('answers as the transaction first read, until the table’s writer says it wrote', () => {
    db.transaction(() => {
      expect(sharesAny(db)).toBe(false)
      expect(sharedNodeOf(db, ROW)).toBeNull()
      share(db, ROW)
      forgetShared(db)
      expect(sharesAny(db)).toBe(true)
      expect(sharedNodeOf(db, ROW)).toBe(NODE)
    })()
  })

  it('names the shared blocks among a list, in one read or from what it kept', () => {
    share(db, ROW)
    share(db, NODE)
    expect([...sharedAmong(db, [ROW, OTHER, NODE, ROW])].sort()).toEqual([
      [NODE, NODE],
      [ROW, NODE],
    ])
    expect([...sharedAmong(db, [OTHER])]).toEqual([])
    db.transaction(() => {
      expect([...sharedAmong(db, [ROW, OTHER])]).toEqual([[ROW, NODE]])
      expect(sharedNodeOf(db, OTHER)).toBeNull()
      expect([...sharedAmong(db, [OTHER, ROW, NODE])].sort()).toEqual([
        [NODE, NODE],
        [ROW, NODE],
      ])
    })()
  })
})

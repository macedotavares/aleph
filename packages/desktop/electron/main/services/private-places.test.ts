// The private places of a shared node's lists (docs/plans/private-rows.md, step 2): read in position order while their
// parent is a row of a shared node, and turned into ordinary places only once their node has a home elsewhere.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { anyPrivate, dropPrivate, hasHome, privateUnder, putPrivate, settleArrived } from './private-places.js'

let dir: string
let db: Database

const block = (id: string): void => {
  db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, 0)').run(id, id)
}
const place = (id: string, parent: string | null, position: string): void => {
  db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)').run(`${id}@${parent ?? ''}`, id, parent, position)
}
const share = (...ids: string[]): void => {
  for (const id of ids) db.prepare('INSERT INTO shared_blocks (block_id, node_id) VALUES (?, ?)').run(id, 'trip')
}
const placesOf = (id: string): unknown[] => db.prepare('SELECT parent_id, position FROM placements WHERE block_id = ? ORDER BY parent_id').all(id)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-private-'))
  db = openDatabase(dir)
  block('trip')
  block('list')
  block('elsewhere')
  share('trip', 'list')
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('the private places', () => {
  it('reads those of a shared row in position order, moves one put again, and drops one', () => {
    expect(anyPrivate(db)).toBe(false)
    putPrivate(db, 'trip', 'camping', 'a2')
    putPrivate(db, 'trip', 'notes', 'a1')
    putPrivate(db, 'trip', 'camping', 'a0')
    expect(anyPrivate(db)).toBe(true)
    expect(privateUnder(db, 'trip')).toEqual([
      { block_id: 'camping', position: 'a0' },
      { block_id: 'notes', position: 'a1' },
    ])
    dropPrivate(db, 'trip', 'camping')
    expect(privateUnder(db, 'trip')).toEqual([{ block_id: 'notes', position: 'a1' }])
  })

  it('shows none under a parent that is no row of a shared node', () => {
    putPrivate(db, 'elsewhere', 'camping', 'a0')
    expect(privateUnder(db, 'elsewhere')).toEqual([])
  })

  it('counts a node as having a home when its block has a place under a parent or is in the Trash', () => {
    expect(hasHome(db, 'camping')).toBe(false)
    block('camping')
    expect(hasHome(db, 'camping')).toBe(false)
    place('camping', null, 'a0')
    expect(hasHome(db, 'camping')).toBe(false)
    place('camping', 'elsewhere', 'a0')
    expect(hasHome(db, 'camping')).toBe(true)
    block('notes')
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('notes')
    expect(hasHome(db, 'notes')).toBe(true)
  })

  it('leaves a node with no place elsewhere as a private place', () => {
    putPrivate(db, 'trip', 'camping', 'a1')
    settleArrived(db)
    block('camping')
    settleArrived(db)
    expect(placesOf('camping')).toEqual([])
    expect(privateUnder(db, 'trip')).toEqual([{ block_id: 'camping', position: 'a1' }])
  })

  it('turns one whose node has a home into a place at the same position, and adds none where the parent has one', () => {
    block('camping')
    place('camping', 'elsewhere', 'a0')
    putPrivate(db, 'trip', 'camping', 'a1')
    putPrivate(db, 'list', 'camping', 'a5')
    place('camping', 'list', 'a2')
    settleArrived(db)
    expect(placesOf('camping')).toEqual([
      { parent_id: 'elsewhere', position: 'a0' },
      { parent_id: 'list', position: 'a2' },
      { parent_id: 'trip', position: 'a1' },
    ])
    expect(anyPrivate(db)).toBe(false)
  })
})

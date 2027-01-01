// A new row's position beside a private place (docs/plans/private-rows.md, step 3): a private place holds a key among
// its parent's rows, so every new key is read past it.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { neighbourPosition, positionAfterLast, positionBeforeFirst } from './positions.js'
import { putPrivate } from './private-places.js'

let dir: string
let db: Database

const row = (id: string, position: string): void => {
  db.prepare('INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, ?, 0, 0)').run(id, id)
  db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)').run(`at-${id}`, id, 'trip', position)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-positions-'))
  db = openDatabase(dir)
  db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES ('trip', 'Trip plan', 0, 0)").run()
  row('ferry', 'a0')
  row('pack', 'a2')
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('a new position beside a private place', () => {
  it('lands before it after the row above, and after it before the row below', () => {
    putPrivate(db, 'trip', 'camping', 'a1')
    const after = neighbourPosition(db, 'trip', 'a1', { after: 'a0' })
    expect(after > 'a0' && after < 'a1').toBe(true)
    const before = neighbourPosition(db, 'trip', 'a1', { before: 'a2' })
    expect(before > 'a1' && before < 'a2').toBe(true)
  })

  it('lands past a private place at either end of the list', () => {
    putPrivate(db, 'trip', 'camping', 'a3')
    putPrivate(db, 'trip', 'notes', 'Zz')
    expect(positionAfterLast(db, 'trip') > 'a3').toBe(true)
    expect(positionBeforeFirst(db, 'trip') < 'Zz').toBe(true)
  })

  it('goes between a row and a private place at an end, when asked to go after or before that row', () => {
    putPrivate(db, 'trip', 'camping', 'a3')
    putPrivate(db, 'trip', 'notes', 'Zz')
    const after = neighbourPosition(db, 'trip', 'a2', { after: 'a2' })
    expect(after > 'a2' && after < 'a3').toBe(true)
    const before = neighbourPosition(db, 'trip', 'a0', { before: 'a0' })
    expect(before > 'Zz' && before < 'a0').toBe(true)
  })
})

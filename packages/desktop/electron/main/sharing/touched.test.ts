// The triggers that see another path write a shared row's text
// (docs/plans/shared-node.md, D42), on a table shaped as the index's. A
// reload from the file deletes a heading's block and inserts it again
// (`org-sync/reload-plan.ts`, `runPlan`), so an insert of a shared row is
// such a write as much as an update of its text is. A row made, moved, taken
// away, sent to the Trash or brought back under a shared row records that
// row's list (SN2).

import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { watchTouched } from './touched.js'

const dbs: Database.Database[] = []

afterEach(() => {
  for (const db of dbs.splice(0)) db.close()
})

/** An index with a shared row and a private one, and the triggers installed; `heard` counts their calls. */
function index(): { db: Database.Database; touched: ReturnType<typeof watchTouched>; heard: () => number } {
  const db = new Database(':memory:')
  dbs.push(db)
  db.exec('CREATE TABLE blocks (id TEXT PRIMARY KEY, content TEXT NOT NULL); CREATE TABLE shared_blocks (block_id TEXT PRIMARY KEY)')
  db.exec('CREATE TABLE placements (id TEXT PRIMARY KEY, block_id TEXT, parent_id TEXT, position TEXT, is_reference INTEGER DEFAULT 0)')
  db.exec('CREATE TABLE trash (block_id TEXT PRIMARY KEY)')
  db.prepare('INSERT INTO blocks (id, content) VALUES (?, ?), (?, ?)').run('row-call', 'Call the harbour office', 'row-own', 'Water the plants')
  db.prepare('INSERT INTO shared_blocks (block_id) VALUES (?)').run('row-call')
  let calls = 0
  const touched = watchTouched(db, () => {
    calls++
  })
  touched.install()
  return { db, touched, heard: () => calls }
}

describe('the rows another path wrote', () => {
  it('records a shared row whose text an update changed, and leaves a private row and the same text alone', () => {
    const { db, touched, heard } = index()
    db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Water the plants daily', 'row-own')
    db.prepare('UPDATE blocks SET content = content WHERE id = ?').run('row-call')
    expect(touched.drain()).toEqual([])
    db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Call the harbour office twice', 'row-call')
    expect(touched.drain()).toEqual(['row-call'])
    expect(heard()).toBe(1)
  })

  it('records a shared row a reload deleted and inserted again', () => {
    const { db, touched, heard } = index()
    db.transaction(() => {
      db.prepare('DELETE FROM blocks WHERE id = ?').run('row-call')
      db.prepare('INSERT INTO blocks (id, content) VALUES (?, ?)').run('row-call', 'Call the harbour office twice')
      db.prepare('DELETE FROM blocks WHERE id = ?').run('row-own')
      db.prepare('INSERT INTO blocks (id, content) VALUES (?, ?)').run('row-own', 'Water the plants daily')
    })()
    expect(touched.drain()).toEqual(['row-call'])
    expect(heard()).toBe(1)
  })

  it('records none of the document’s own writes', () => {
    const { db, touched } = index()
    touched.passing(() => {
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('Call the harbour office soon', 'row-call')
      db.prepare('DELETE FROM blocks WHERE id = ?').run('row-call')
      db.prepare('INSERT INTO blocks (id, content) VALUES (?, ?)').run('row-call', 'Call the harbour office later')
    })
    expect(touched.drain()).toEqual([])
  })

  it('records the shared row a place was made under, moved under, moved from or taken from, and no private row', () => {
    const { db, touched, heard } = index()
    const place = db.prepare('INSERT INTO placements (id, block_id, parent_id, position) VALUES (?, ?, ?, ?)')
    place.run('p-own', 'row-tide', 'row-own', 'a0')
    expect(touched.drainLists()).toEqual([])
    expect(heard()).toBe(0)
    place.run('p-tide', 'row-tide', 'row-call', 'a0')
    expect(touched.drainLists()).toEqual(['row-call'])
    db.prepare('UPDATE placements SET position = ? WHERE id = ?').run('a1', 'p-tide')
    expect(touched.drainLists()).toEqual(['row-call'])
    db.prepare('UPDATE placements SET position = position WHERE id = ?').run('p-own')
    expect(touched.drainLists()).toEqual([])
    db.prepare('UPDATE placements SET parent_id = ? WHERE id = ?').run('row-own', 'p-tide')
    expect(touched.drainLists()).toEqual(['row-call'])
    db.prepare('UPDATE placements SET parent_id = ? WHERE id = ?').run('row-call', 'p-tide')
    expect(touched.drainLists()).toEqual(['row-call'])
    db.prepare('DELETE FROM placements WHERE id = ?').run('p-tide')
    expect(touched.drainLists()).toEqual(['row-call'])
    expect(touched.drain()).toEqual([])
  })

  it('records the shared row above a row sent to the Trash or brought back, and none of the document’s own writes', () => {
    const { db, touched } = index()
    touched.passing(() => {
      db.prepare('INSERT INTO placements (id, block_id, parent_id, position) VALUES (?, ?, ?, ?)').run('p-tide', 'row-tide', 'row-call', 'a0')
    })
    expect(touched.drainLists()).toEqual([])
    db.prepare('INSERT INTO trash (block_id) VALUES (?)').run('row-tide')
    expect(touched.drainLists()).toEqual(['row-call'])
    db.prepare('DELETE FROM trash WHERE block_id = ?').run('row-tide')
    expect(touched.drainLists()).toEqual(['row-call'])
    touched.passing(() => {
      db.prepare('INSERT INTO trash (block_id) VALUES (?)').run('row-tide')
      db.prepare('DELETE FROM placements WHERE id = ?').run('p-tide')
    })
    expect(touched.drainLists()).toEqual([])
    touched.uninstall()
    db.prepare('INSERT INTO placements (id, block_id, parent_id, position) VALUES (?, ?, ?, ?)').run('p-tide', 'row-tide', 'row-call', 'a0')
    expect(touched.drainLists()).toEqual([])
  })
})

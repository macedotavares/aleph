// The triggers that see another path write a shared row's text
// (docs/plans/shared-node.md, D42), on a table shaped as the index's. A
// reload from the file deletes a heading's block and inserts it again
// (`org-sync/reload-plan.ts`, `runPlan`), so an insert of a shared row is
// such a write as much as an update of its text is.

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
})

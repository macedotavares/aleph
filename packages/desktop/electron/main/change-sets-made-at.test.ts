// A row written with its Made at already set (a take, a reload) or deleted with it names its place, as a stamp does
// (macedotavares/aleph-backlog#1478): the place's references and orphan mark follow.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { PERSON, SOURCE } from '../../test-support/writer-workspace.js'
import { openDatabase } from './db/index.js'
import { loadWorkspace } from './org-sync/load.js'
import { ChangeSets } from './change-sets.js'

let dir: string
let db: Database
let changes: ChangeSets

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-change-sets-made-at-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  changes = new ChangeSets(db)
  changes.install()
  changes.drain()
})

afterEach(() => {
  changes.uninstall()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const insert = (id: string, madeAt: string | null) =>
  db.prepare('INSERT INTO blocks (id, content, created_at, updated_at, made_at) VALUES (?, ?, 1, 1, ?)').run(id, 'a row', madeAt)

describe("a row's Made at in a change set", () => {
  it('an insert with a Made at names its place', () => {
    insert('made-here', PERSON)
    expect(changes.drain()?.refs).toContain(PERSON)
  })

  it('a delete of a row with a Made at names its place', () => {
    insert('made-here', PERSON)
    changes.drain()
    db.prepare('DELETE FROM blocks WHERE id = ?').run('made-here')
    expect(changes.drain()?.refs).toContain(PERSON)
  })

  it('a row with none names no place', () => {
    insert('made-nowhere', null)
    expect(changes.drain()?.refs ?? []).not.toContain(PERSON)
  })
})

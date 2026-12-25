// What an old index hands a rebuild (`readLocalState`): the org files it recorded, so a rebuild reads Aleph's copy of
// one the folder lacks (backlog #2019, docs/plans/returning-files.md, decision 11), apart from the `.aleph/` copies'
// records it already carried.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from './db/index.js'
import { recordFound } from './org-file-state.js'
import { recordFile } from './workspace-files.js'
import { readLocalState } from './local-state.js'

let root: string
let db: Database

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-local-state-'))
  db = openDatabase(root)
})

afterEach(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})

describe('the local state an old index hands a rebuild', () => {
  it('names the org files the index recorded, apart from the records of the folder’s copies', () => {
    recordFound(
      db,
      new Map([
        ['home.org', { blob: 'a'.repeat(40), size: 10, mtimeMs: 1 }],
        ['library/2026-10.org', { blob: 'b'.repeat(40), size: 20, mtimeMs: 2 }],
      ]),
      [],
    )
    recordFile(db, 'trash.org', 'c'.repeat(64), 3)
    const local = readLocalState(db)
    expect([...(local?.orgFiles ?? [])].sort()).toEqual(['home.org', 'library/2026-10.org'])
    expect([...(local?.records.keys() ?? [])]).toEqual(['trash.org'])
  })

  it('names none from an index that keeps no record of the org files', () => {
    db.exec('DROP TABLE org_files')
    expect(readLocalState(db)?.orgFiles).toEqual([])
  })
})

// A block's content kind as the window derives it (`contentKind`, shared,
// for the rows it makes at the key, P4) equals what the index's triggers
// write (`contentKindSql`), over texts of every kind and the edges between.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { contentKind } from '@aleph/shared'
import { openDatabase } from '../db/index.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-content-kind-'))
  db = openDatabase(dir)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const TEXTS = [
  '', ' ', 'plain words', 'Call the bank <2026-10-12 Mon>', 'see [2026-10-12 Mon]', '<2026-1-12>',
  'Lunch on [[id:a][Friday, 9 October]]', '[[id:a][Fridays]]', '][Sunday, ', 'See [[id:a][Ana]]', '[[id:a]]',
  'Read https://example.com', 'a :// b', '[[', '42', ' 42 ', '\t42', '3.14', '-5', '+1,000', '1-2-3', '4 2', '.', '+-', '42a',
  '٤٢', 'x [[id:a][Monday, 1]] <2026-10-12>',
]

describe('a block’s content kind', () => {
  it('is what the triggers write, for every text, and none in code', () => {
    const insert = db.prepare("INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, ?, 0, 0)")
    const read = db.prepare('SELECT type FROM blocks WHERE id = ?').pluck()
    TEXTS.forEach((text, i) => {
      for (const kind of [null, 'code']) {
        const id = `${kind ?? 'plain'}-${i}`
        insert.run(id, text, kind)
        expect([text, kind, contentKind(text, kind)]).toEqual([text, kind, read.get(id) ?? null])
      }
    })
  })
})

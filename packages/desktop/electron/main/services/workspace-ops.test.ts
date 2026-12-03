// Writing the workspace from outside (docs/engine.md, Writing the workspace
// from outside): a field whose values are nodes takes a value by its ref, and
// text is refused (docs/plans/one-field-type-for-writing.md, step 13).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getBlockProperties } from './blocks.js'
import { addFieldValue } from './workspace-ops.js'

const STAMP = '[2026-11-24 Tue 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `wo000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const FILM = id(1)
const DIRECTOR_NODE = id(2)
const DIRECTOR = id(10)
const NOTE = id(11)

const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'A film', FILM) +
  h(3, 'Lena Varga', DIRECTOR_NODE) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'director', DIRECTOR, ':TYPE: free\n:MULTI: false\n:VALUES: nodes\n') +
  h(3, 'remark', NOTE, ':TYPE: free\n:MULTI: false\n')

let dir: string
let db: Database
const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })
const valuesOf = (field: string) =>
  (getBlockProperties(ctx(), FILM).find((p) => p.key === field)?.values ?? []).map((v) => v.refBlockId)

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-workspace-ops-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('a field value written from outside', () => {
  it('is refused as text by a field whose values are nodes, and writes nothing', () => {
    const blocks = db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()
    expect(() => addFieldValue(ctx(), FILM, 'director', 'Lena Varga', new Map())).toThrow(/takes a node: give it by "ref"/u)
    expect(valuesOf('director')).toEqual([])
    expect(db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()).toBe(blocks)
  })

  it('is written as a pick by its ref in a field whose values are nodes', () => {
    addFieldValue(ctx(), FILM, 'director', { ref: DIRECTOR_NODE }, new Map())
    expect(valuesOf('director')).toEqual([DIRECTOR_NODE])
  })

  it('is written as text in a freeform field, as before', () => {
    addFieldValue(ctx(), FILM, 'remark', 'seen twice', new Map())
    const values = getBlockProperties(ctx(), FILM).find((p) => p.key === 'remark')?.values ?? []
    // One value, its own block holding the text as written, as the field's editor makes it (MB9, docs/test-audit.md).
    expect(values).toHaveLength(1)
    expect(db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(values[0]?.refBlockId ?? '')).toBe('seen twice')
  })
})

// The kept page (docs/plans/keep-page.md, `keep-page.ts`): a page in the
// Library tagged #page, its fields, its article's rows with a heading holding
// what follows it, the local copy a file chip, and a row under yours linking
// to it; its fields made once.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock, getBlockProperties, getBlockTags } from './blocks.js'
import type { Ctx } from './context.js'
import { makeKeptPage } from './keep-page.js'
import { getChildren } from './placements.js'
import { positionAfterLast } from './positions.js'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-keep-page-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

describe('a kept page', () => {
  it('is a page in the Library with its fields, its article as rows, its copy, and a row under yours linking to it', () => {
    const row = createBlock(ctx(), 'https://example.com/a', null, HOME, positionAfterLast(db, HOME)).block.id
    const made = makeKeptPage(ctx(), {
      rowId: row,
      url: 'https://example.com/a',
      title: 'On [[keeping]] pages',
      blocks: [
        { level: 0, text: 'An opening.' },
        { level: 2, text: 'Why' },
        { level: 0, text: 'Because links rot.' },
        { level: 3, text: 'How fast' },
        { level: 0, text: 'Fast.' },
        { level: 2, text: 'How' },
        { level: 0, text: 'Keep them.' },
      ],
      copy: 'assets/On keeping pages.html',
      archived: ['https://web.archive.org/web/2026/https://example.com/a'],
    })
    expect(getBlockTags(ctx(), made.pageId).map((t) => t.tag)).toEqual(['page'])
    expect(db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(made.pageId)).toEqual([LIBRARY_BLOCK_ID])
    const fields = Object.fromEntries(getBlockProperties(ctx(), made.pageId).map((p) => [p.key, p.values.map((v) => (v as { value: string }).value)]))
    expect(fields['Address']).toEqual(['https://example.com/a'])
    expect(fields['Archived at']).toEqual(['https://web.archive.org/web/2026/https://example.com/a'])
    expect(fields['Kept']).toHaveLength(1)
    const rows = getChildren(ctx(), made.pageId)
    expect(rows.map((r) => r.block.content)).toEqual(['[[file:assets/On keeping pages.html][On keeping pages (local copy)]]', 'An opening.', 'Why', 'How'])
    const why = rows.find((r) => r.block.content === 'Why')!.block.id
    expect(getChildren(ctx(), why).map((r) => r.block.content)).toEqual(['Because links rot.', 'How fast'])
    expect(getChildren(ctx(), row).map((r) => r.block.content)).toEqual([`[[id:${made.pageId}][On keeping pages]]`])
    // A second keep binds no field twice.
    const again = makeKeptPage(ctx(), { rowId: row, url: 'https://example.com/b', title: 'B', blocks: null, copy: null, archived: [] })
    expect(getBlockProperties(ctx(), again.pageId).filter((p) => p.key === 'Address')).toHaveLength(1)
  })
})

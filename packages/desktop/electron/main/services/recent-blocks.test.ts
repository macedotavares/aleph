// A node picker's list before anything is typed: the blocks edited most
// recently (`recentBlocks`), for the node clause and `move to…`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME_BLOCK_ID, PROPERTIES_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import type { Ctx } from './context.js'
import { recentBlocks } from './blocks.js'

let dir: string
let db: Database
let ctx: Ctx

function block(id: string, content: string, updatedAt: number, parentId: string | null = HOME_BLOCK_ID): void {
  db.prepare(
    'INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (?, ?, NULL, NULL, 0, ?)',
  ).run(id, content, updatedAt)
  if (parentId !== null) {
    db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at, is_reference) VALUES (?, ?, ?, ?, 0, 0)',
    ).run(`p-${id}`, id, parentId, `a${updatedAt}`)
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-recent-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('recentBlocks', () => {
  it('lists named, placed blocks, the latest edit first', () => {
    block('old', 'Old note', 10)
    block('new', 'New note', 30)
    block('mid', 'Middle note', 20)
    expect(recentBlocks(ctx).map((b) => b.block.id).slice(0, 3)).toEqual(['new', 'mid', 'old'])
  })

  it('leaves out empty rows, unplaced blocks, the trash and schema', () => {
    block('keep', 'A real note', 50)
    block('blank', '   ', 60)
    block('orphan', 'A value block', 70, null)
    block('gone', 'Trashed note', 80)
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('gone')
    block('def', 'status', 90, PROPERTIES_BLOCK_ID)
    db.prepare(
      "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('def', 'text', 0, 0, 0)",
    ).run()
    const ids = recentBlocks(ctx).map((b) => b.block.id)
    expect(ids).toContain('keep')
    for (const id of ['blank', 'orphan', 'gone', 'def']) expect(ids).not.toContain(id)
  })

  it('leaves out the rows of a block in the Trash, which go with it', () => {
    block('parent', 'A list', 10)
    block('row', 'A row of the list', 20, 'parent')
    db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run('parent')
    expect(recentBlocks(ctx).map((b) => b.block.id)).not.toContain('row')
  })

  it('stops at its limit', () => {
    for (let i = 0; i < 20; i++) block(`b${i}`, `Note ${i}`, i + 1)
    expect(recentBlocks(ctx, 5)).toHaveLength(5)
  })
})

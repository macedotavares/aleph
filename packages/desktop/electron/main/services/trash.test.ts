// Cascade-trash rules for tag-template copies.
//
// The skip conditions are what stop this from deleting user content that
// merely started life as a template, so each one gets its own case.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import type { Ctx } from './context.js'
import { cascadeTrashTemplateCopies } from './trash.js'

let db: Database
let dir: string
let ctx: Ctx

function freshDb(): void {
  dir = mkdtempSync(join(tmpdir(), 'aleph-trash-'))
  db = openDatabase(dir)
  // Anchor block referenced as parent_id by test placements.
  db.exec(
    "INSERT INTO blocks (id, content, type, created_at, updated_at) VALUES ('user-block', 'User', NULL, 0, 0)",
  )
  ctx = { db, requestOrgSync: () => {} }
}

function insertBlock(
  id: string,
  content: string,
  tag: string | null,
  src: string | null,
): void {
  db.prepare(
    'INSERT INTO blocks (id, content, type, template_tag, template_source_id, created_at, updated_at) ' +
      'VALUES (?, ?, NULL, ?, ?, 0, 0)',
  ).run(id, content, tag, src)
}

function insertPlacement(id: string, blockId: string, parentId: string): void {
  db.prepare(
    "INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, 'a0', 0)",
  ).run(id, blockId, parentId)
}

function isTrashed(blockId: string): boolean {
  const n = db
    .prepare('SELECT COUNT(*) FROM trash WHERE block_id = ?')
    .pluck()
    .get(blockId) as number
  return n > 0
}

describe('cascadeTrashTemplateCopies', () => {
  beforeEach(() => {
    freshDb()
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('cascade trashes unevolved template copies', () => {
    // Source under tag block; copy under user block.
    insertBlock('src1', 'Tracklist', null, null)
    insertBlock('copy1', 'Tracklist', 'album', 'src1')
    insertPlacement('p1', 'copy1', 'user-block')
    cascadeTrashTemplateCopies(ctx, 'src1', 0)
    expect(isTrashed('copy1')).toBe(true)
  })

  it('cascade skips copy with user-added child', () => {
    insertBlock('src1', 'Tracklist', null, null)
    insertBlock('copy1', 'Tracklist', 'album', 'src1')
    insertPlacement('p1', 'copy1', 'user-block')
    // User added a non-templated child under the copy.
    insertBlock('user_kid', 'Track 1', null, null)
    insertPlacement('p2', 'user_kid', 'copy1')
    cascadeTrashTemplateCopies(ctx, 'src1', 0)
    expect(isTrashed('copy1'), 'copy with user-added child should survive').toBe(false)
  })

  it('cascade skips copy referenced by property value', () => {
    insertBlock('src1', 'Tracklist', null, null)
    insertBlock('copy1', 'Tracklist', 'album', 'src1')
    insertPlacement('p1', 'copy1', 'user-block')
    // Need a property + property def so the FK references resolve.
    insertBlock('pd1', 'rating', null, null)
    db.exec(
      "INSERT INTO property_definitions (id, type, multi, created_at, updated_at) VALUES ('pd1', 'text', 0, 0, 0)",
    )
    db.exec(
      'INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) ' +
        "VALUES ('bp1', 'user-block', 'rating', '', 'adhoc', 'pd1', 0, 0)",
    )
    db.exec(
      'INSERT INTO block_property_values (id, property_id, value, ref_block_id, position, created_at, updated_at) ' +
        "VALUES ('bpv1', 'bp1', '', 'copy1', 0, 0, 0)",
    )
    cascadeTrashTemplateCopies(ctx, 'src1', 0)
    expect(isTrashed('copy1'), 'copy referenced as property value should survive').toBe(false)
  })

  it('cascade recurses into template subtree', () => {
    // Template: outer → inner. User block has copies of both.
    insertBlock('src_outer', 'Attendees', null, null)
    insertBlock('src_inner', 'John', null, null)
    insertPlacement('ps1', 'src_inner', 'src_outer')

    insertBlock('copy_outer', 'Attendees', 'meeting', 'src_outer')
    insertBlock('copy_inner', 'John', 'meeting', 'src_inner')
    insertPlacement('p1', 'copy_outer', 'user-block')
    insertPlacement('p2', 'copy_inner', 'copy_outer')

    // copy_inner is the only thing under copy_outer — no user content, so
    // copy_outer should also cascade after copy_inner is trashed.
    cascadeTrashTemplateCopies(ctx, 'src_outer', 0)
    expect(isTrashed('copy_inner')).toBe(true)
    expect(isTrashed('copy_outer')).toBe(true)
  })
})

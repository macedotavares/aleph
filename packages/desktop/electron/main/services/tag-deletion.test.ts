// Deleting a tag, per decision #9 of the tag & property outline program.
//
// The half that matters is durability. Before this existed, deleting the tag
// BLOCK left every row in `block_tags` alone, so the loader's pass 4 —
// `syncTagTemplate` over `SELECT DISTINCT tag FROM block_tags` — called
// `findOrCreateTagBlock` and put the tag back on the next sync. The gesture
// appeared to work and then undid itself. So the assertions below are mostly
// about what is NOT left behind.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { openDatabase } from '../db/index.js'
import type { Ctx } from './context.js'
import { deleteTag, getBlockProperties, getTagUsage } from './blocks.js'

const TAGS_BLOCK_ID = '00000000-0000-0000-0000-000000000004'

let db: Database
let dir: string
let ctx: Ctx

function block(id: string, content: string, parent: string | null): void {
  db.prepare(
    'INSERT OR REPLACE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, 0, 0)',
  ).run(id, content)
  if (parent !== null) {
    db.prepare(
      'INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (?, ?, ?, ?, 0)',
    ).run(`p-${id}`, id, parent, 'a0')
  }
}

function tagBlock(name: string): void {
  block(`tagblock-${name}`, name, TAGS_BLOCK_ID)
}

function tag(blockId: string, name: string): void {
  db.prepare('INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, ?, 0)').run(
    blockId,
    name,
  )
}

/** Bind `propId` to `name`. Its blocks read the field; none stores a row (P3). */
function bind(name: string, propId: string): void {
  // A definition is a block under the Properties anchor with a
  // `property_definitions` row; `tag_properties.property_id` has a foreign key
  // onto it, and that onto `blocks(id)`.
  db.prepare(
    'INSERT OR IGNORE INTO blocks (id, content, type, created_at, updated_at) VALUES (?, ?, NULL, 0, 0)',
  ).run(propId, propId)
  db.prepare(
    "INSERT OR IGNORE INTO property_definitions (id, type, multi, created_at, updated_at) " +
      "VALUES (?, 'text', 1, 0, 0)",
  ).run(propId)
  db.prepare(
    'INSERT INTO tag_properties (tag, property_id, position, required, created_at) VALUES (?, ?, 0, 0, 0)',
  ).run(name, propId)
}

/** A value in `propId`'s field on `blockId`, with the row its first value stores. */
function value(blockId: string, propId: string, text: string): void {
  const row = `bp-${blockId}-${propId}`
  db.prepare(
    "INSERT INTO block_properties (id, block_id, key, property_id, source, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, 'tag', 0, 0)",
  ).run(row, blockId, propId, propId)
  db.prepare(
    'INSERT INTO block_property_values (id, property_id, value, position, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)',
  ).run(`v-${row}`, row, text, 'a0')
}

/** Each field `blockId` reads: its definition, source and values. */
function fields(blockId: string): Array<[string | null, string, string[]]> {
  return getBlockProperties(ctx, blockId).map(p => [p.propertyId, p.source, p.values.map(v => v.value)])
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-tagdel-'))
  db = openDatabase(dir)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('deleteTag', () => {
  it('strips the tag from every block, so the loader cannot resurrect it', () => {
    tagBlock('album')
    for (const id of ['b1', 'b2', 'b3']) {
      block(id, id, null)
      tag(id, 'album')
    }

    const removed = deleteTag(ctx, 'album')

    expect(removed.carriers.sort()).toEqual(['b1', 'b2', 'b3'])
    // The one that matters: pass 4 iterates DISTINCT tag from block_tags.
    const distinct = db.prepare('SELECT DISTINCT tag FROM block_tags').pluck().all()
    expect(distinct).not.toContain('album')
    // And the tag block is trashed, so `findOrCreateTagBlock` would not find it.
    const trashed = db.prepare('SELECT block_id FROM trash').pluck().all()
    expect(trashed).toContain('tagblock-album')
  })

  it('trashes the containers under the tag block, not just its root', () => {
    // Leaving `Fields` behind points its placement at a trashed parent:
    // invisible in the org file, because the serializer walks down from Root
    // and never reaches it, and still sitting in SQLite until a full reload.
    tagBlock('album')
    block('fields', 'Fields', 'tagblock-album')
    block('binding', 'author', 'fields')
    block('template', 'Template', 'tagblock-album')

    deleteTag(ctx, 'album')

    const trashed = db.prepare('SELECT block_id FROM trash').pluck().all()
    expect(trashed).toEqual(
      expect.arrayContaining(['tagblock-album', 'fields', 'binding', 'template']),
    )
  })

  it('keeps a property the user filled in, and drops an empty one', () => {
    tagBlock('album')
    block('b1', 'Kind of Blue', null)
    tag('b1', 'album')
    bind('album', 'prop-year')
    bind('album', 'prop-label')
    value('b1', 'prop-year', '1959')
    expect(fields('b1')).toEqual([
      ['prop-year', 'tag', ['1959']],
      ['prop-label', 'tag', []],
    ])

    deleteTag(ctx, 'album')

    // The filled one survives, no longer claiming a schema, its value
    // untouched; the empty one goes with the tag.
    expect(fields('b1')).toEqual([['prop-year', 'trashed', ['1959']]])
    // Nothing was written per block: the stored row is as it was.
    expect(db.prepare('SELECT id, source FROM block_properties').all()).toEqual([
      { id: 'bp-b1-prop-year', source: 'tag' },
    ])
  })

  it('leaves the property definitions alone', () => {
    // They live under the Properties anchor and may be bound to other tags.
    tagBlock('album')
    block('b1', 'Kind of Blue', null)
    tag('b1', 'album')
    bind('album', 'prop-year')

    const removed = deleteTag(ctx, 'album')

    expect(removed.bindings).toEqual(['prop-year'])
    expect(db.prepare('SELECT COUNT(*) FROM blocks WHERE id = ?').pluck().get('prop-year')).toBe(1)
    const trashed = db.prepare('SELECT block_id FROM trash').pluck().all()
    expect(trashed).not.toContain('prop-year')
  })

  it("does not disturb another tag's binding to the same definition", () => {
    tagBlock('album')
    tagBlock('record')
    block('b1', 'Kind of Blue', null)
    block('b2', 'Blue Train', null)
    tag('b1', 'album')
    tag('b2', 'record')
    bind('album', 'prop-year')
    bind('record', 'prop-year')

    deleteTag(ctx, 'album')

    const stillBound = db
      .prepare('SELECT tag FROM tag_properties WHERE property_id = ?')
      .pluck()
      .all('prop-year')
    expect(stillBound).toEqual(['record'])
    // b2's field still comes from its schema, because b2 still has its tag.
    expect(fields('b2')).toEqual([['prop-year', 'tag', []]])
    expect(fields('b1')).toEqual([])
  })

  it('returns what it removed, read before the delete', () => {
    tagBlock('album')
    block('b1', 'one', null)
    tag('b1', 'album')
    bind('album', 'prop-year')

    const removed = deleteTag(ctx, 'album')

    expect(removed).toEqual({
      carriers: ['b1'],
      bindings: ['prop-year'],
      tagBlockId: 'tagblock-album',
      // No tag here makes tasks, so no box came or went (T9).
      tasks: { before: null, after: null, boxes: [], fields: [] },
    })
  })

  it('handles a tag nothing carries', () => {
    tagBlock('unused')
    const removed = deleteTag(ctx, 'unused')
    expect(removed.carriers).toEqual([])
    expect(db.prepare('SELECT block_id FROM trash').pluck().all()).toContain('tagblock-unused')
  })
})

describe('getTagUsage', () => {
  it('counts carriers and the search nodes that filter on the tag', () => {
    tagBlock('album')
    for (const id of ['b1', 'b2']) {
      block(id, id, null)
      tag(id, 'album')
    }
    block('s1', 'Albums', null)
    block('s2', 'Records', null)
    block('s3', 'Everything', null)
    const q = db.prepare(
      'INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, 0)',
    )
    q.run('s1', '{"kind":"tag","op":"has-any","tags":["album"]}')
    // Nested inside a boolean group — the walk has to reach it.
    q.run('s2', '{"kind":"and","clauses":[{"kind":"tag","op":"has-any","tags":["album"]},{"kind":"tag","op":"has-any","tags":["jazz"]}]}')
    q.run('s3', '{"kind":"tag","op":"has-any","tags":["jazz"]}')

    expect(getTagUsage(ctx, 'album')).toEqual({ blockCount: 2, searchNodeCount: 2, extendedByCount: 0 })
  })

  it('ignores a query it cannot parse', () => {
    block('s1', 'Broken', null)
    db.prepare(
      'INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, 0)',
    ).run('s1', 'not json')
    expect(getTagUsage(ctx, 'album')).toEqual({ blockCount: 0, searchNodeCount: 0, extendedByCount: 0 })
  })
})

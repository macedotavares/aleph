// The reads that lived in blocks.ts until its split (docs/plans/split-blocks.md) and that no other test runs
// (MA10, docs/test-audit.md): the tag picker's search, the tags whose fields hold every property asked, which
// of a page's nodes a reload left, and the four reads the window's channels pass through.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DIRECTOR, FILM, NOTE_TAG, PERSON, PROJECT, SOURCE, STATUS, STEP, valueBlockOf, WRITE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { existingBlocks, findPropertyOwner, getPlacementCount } from './block-reads.js'
import { addTag } from './tag-edits.js'
import { createBlock } from './block-edits.js'
import { getTagsWithProperties, searchTags } from './tag-schema.js'
import { addPropertyValue } from './block-properties.js'
import { propertyValueSuggestions } from './property-value-suggestions.js'
import { getBlockRow } from './result-rows.js'
import { trashBlock } from './trash.js'

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-blocks-reads-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('searchTags', () => {
  it('lists the tags under Tags, in order, when nothing is typed', () => {
    expect(searchTags(ctx, '')).toEqual(['note', 'task'])
  })

  it('finds a tag by the words typed, an underscore read as a space', () => {
    createBlock(ctx, 'a row', null, PROJECT, 'zz')
    const row = db.prepare("SELECT id FROM blocks WHERE content = 'a row'").pluck().get() as string
    addTag(ctx, row, 'nova_etiqueta')
    expect(searchTags(ctx, 'nova e')).toEqual(['nova_etiqueta'])
    expect(searchTags(ctx, 'tas')).toEqual(['task'])
  })

  it('lists a tag typed in Emacs that has no block yet', () => {
    db.prepare("INSERT INTO block_tags (block_id, tag, created_at) VALUES (?, 'typed_outside', 0)").run(PROJECT)
    expect(searchTags(ctx, '')).toContain('typed_outside')
    expect(searchTags(ctx, 'typed')).toEqual(['typed_outside'])
  })

  it('leaves out a tag block in the Trash', () => {
    trashBlock(ctx, NOTE_TAG)
    expect(searchTags(ctx, '')).toEqual(['task'])
  })
})

describe('getTagsWithProperties', () => {
  it('answers nothing for no property', () => {
    expect(getTagsWithProperties(ctx, [])).toEqual([])
  })

  it('lists the tags whose fields hold the property, the inherited ones included', () => {
    expect(getTagsWithProperties(ctx, [STATUS])).toEqual(['note', 'task'])
  })

  it('asks every property: a tag holding one of two is left out', () => {
    expect(getTagsWithProperties(ctx, [STATUS, DIRECTOR])).toEqual([])
    expect(getTagsWithProperties(ctx, [DIRECTOR])).toEqual([])
  })
})

describe('existingBlocks', () => {
  it('answers none for none asked', () => {
    expect(existingBlocks(ctx, [])).toEqual([])
  })

  it('keeps the ids the index holds and leaves out the ones a reload lost', () => {
    const answer = existingBlocks(ctx, [PROJECT, 'ffffffff-0000-4000-a000-000000000000', PERSON])
    expect(answer.sort()).toEqual([PERSON, PROJECT].sort())
  })
})

describe('the reads the channels pass through', () => {
  it('get_block_row: a row with its placement, and null for a node that is gone or trashed', () => {
    expect(getBlockRow(ctx, PROJECT)?.block.content).toBe('Project')
    expect(getBlockRow(ctx, 'ffffffff-0000-4000-a000-000000000000')).toBeNull()
    trashBlock(ctx, PROJECT)
    expect(getBlockRow(ctx, PROJECT)).toBeNull()
  })

  it('get_placement_count: the places a node has', () => {
    expect(getPlacementCount(ctx, PROJECT)).toBe(2)
    expect(getPlacementCount(ctx, 'ffffffff-0000-4000-a000-000000000000')).toBe(0)
  })

  it('find_property_owner: the node whose field holds the value, null once that node is trashed or when no field holds it', () => {
    const value = valueBlockOf(db, FILM)
    expect(findPropertyOwner(ctx, value)).toBe(FILM)
    expect(findPropertyOwner(ctx, WRITE)).toBeNull()
    trashBlock(ctx, FILM)
    expect(findPropertyOwner(ctx, value)).toBeNull()
  })

  it("get_property_value_suggestions: the nodes the field holds, leaving out the cell asked from and another cell's own text", () => {
    const made = createBlock(ctx, 'Wong', null, null, 'a0').block.id
    addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Wong', made)
    expect(propertyValueSuggestions(ctx, DIRECTOR, '', null).map((b) => b.id)).toEqual([made])
    expect(propertyValueSuggestions(ctx, DIRECTOR, 'won', null).map((b) => b.id)).toEqual([made])
    expect(propertyValueSuggestions(ctx, DIRECTOR, '', made)).toEqual([])
    expect(propertyValueSuggestions(ctx, DIRECTOR, 'zzz', null)).toEqual([])
  })
})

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
import { cascadeTrashTemplateCopies, restoreBlock, restoreBlocks, trashBlock } from './trash.js'
import { bringBack } from './take-away.js'
import { createBlock } from './block-edits.js'
import { deleteRendering } from './delete-rendering.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createPropertyDefinition } from './property-definitions.js'
import { addPropertyValue } from './block-properties.js'
import { fieldRowId } from './tag-fields.js'
import { drawer as headingDrawer } from '../../../test-support/org-headings.js'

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

// Backlog, Properties & tags (filed 2026-11-21): a Template row's Delete
// takes the copies nobody edited with it (the cascade above), and its
// Restore, which is also the Delete's undo, brought back the row alone.
describe('a Template row back from the trash', () => {
  const STAMP = '[2026-11-01 Sun 09:00]'
  const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
  const HOME = '00000000-0000-0000-0000-000000000008'
  const TAG = 'tr000000-0000-4000-a000-0000000000b1'
  const TEMPLATE = 'tr000000-0000-4000-a000-0000000000b2'
  const WEBSITE = 'tr000000-0000-4000-a000-0000000000b3'
  const SHOP = 'tr000000-0000-4000-a000-0000000000b4'
  const CAFE = 'tr000000-0000-4000-a000-0000000000b5'
  const SOURCE =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${drawer(HOME)}*** Website  :proj:\n${drawer(WEBSITE)}*** Shop  :proj:\n${drawer(SHOP)}*** Cafe  :proj:\n${drawer(CAFE)}` +
    `** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}*** proj\n${drawer(TAG)}` +
    `**** Template\n${drawer(TEMPLATE, ':KIND: template\n')}`

  function withCtx(fn: (ctx: Ctx) => void): void {
    const tmp = mkdtempSync(join(tmpdir(), 'aleph-trash-template-'))
    try {
      const tdb = openDatabase(tmp)
      try {
        loadWorkspace(tdb, SOURCE)
        fn({ db: tdb, requestOrgSync: () => {} })
      } finally {
        tdb.close()
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }

  const copyUnder = (d: Database, parent: string, source: string) =>
    d.prepare('SELECT b.id FROM blocks b JOIN placements p ON p.block_id = b.id WHERE p.parent_id = ? AND b.template_source_id = ?').pluck().get(parent, source) as string
  const trashedIn = (d: Database, id: string) => d.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined
  const placementOf = (d: Database, id: string, parent: string) =>
    d.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent) as string
  /** Where each copy stands and what it holds, to compare before the Delete and after the Restore. */
  const standing = (d: Database, ids: string[]) =>
    ids.map((id) => ({
      id,
      places: d.prepare('SELECT id, parent_id, position FROM placements WHERE block_id = ? ORDER BY id').all(id),
      under: d.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(id),
      content: d.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id),
    }))

  /** A row with a row under it typed into the Template: each node of the tag takes a copy of both. */
  function templateRow(ctx: Ctx): { row: string; inner: string } {
    const row = createBlock(ctx, 'Checklist', null, TEMPLATE, 'a0').block.id
    const inner = createBlock(ctx, 'A step', null, row, 'a0').block.id
    return { row, inner }
  }

  for (const [how, restore] of [
    ['Restore from the Trash', (ctx: Ctx, id: string) => void restoreBlock(ctx, id)],
    ['the Delete undone', (ctx: Ctx, id: string) => void bringBack(ctx, id)],
    ['a selection’s Delete undone', (ctx: Ctx, id: string) => { restoreBlocks(ctx, [id]) }],
  ] as const) {
    it(`${how}: the copies its Delete took come back where they were, and none other`, () => {
      withCtx((ctx) => {
        const d = ctx.db
        const { row, inner } = templateRow(ctx)
        const websiteCopy = copyUnder(d, WEBSITE, row)
        const shopCopy = copyUnder(d, SHOP, row)
        const cafeCopy = copyUnder(d, CAFE, row)
        const websiteInner = copyUnder(d, websiteCopy, inner)
        const shopInner = copyUnder(d, shopCopy, inner)
        // The Shop's copy someone built on, which the cascade leaves.
        const mine = createBlock(ctx, 'A row of mine', null, shopCopy, 'z0').block.id
        // The Cafe's copy someone deleted by hand, before the row went.
        deleteRendering(ctx, placementOf(d, cafeCopy, CAFE))
        expect(trashedIn(d, cafeCopy)).toBe(true)
        const before = standing(d, [websiteCopy, websiteInner, shopCopy, shopInner, mine])

        deleteRendering(ctx, placementOf(d, row, TEMPLATE))
        expect(trashedIn(d, row)).toBe(true)
        expect(trashedIn(d, websiteCopy)).toBe(true)
        expect(trashedIn(d, websiteInner)).toBe(true)
        expect(trashedIn(d, shopCopy)).toBe(false)

        restore(ctx, row)
        expect(trashedIn(d, row)).toBe(false)
        expect(trashedIn(d, inner)).toBe(false)
        // The copies the Delete took, back where they stood.
        expect(trashedIn(d, websiteCopy)).toBe(false)
        expect(trashedIn(d, websiteInner)).toBe(false)
        // The edited copy as it was, and the one deleted by hand still in the trash.
        expect(standing(d, [websiteCopy, websiteInner, shopCopy, shopInner, mine])).toEqual(before)
        expect(trashedIn(d, cafeCopy)).toBe(true)
        expect(d.prepare('SELECT COUNT(*) FROM block_template_declines WHERE block_id = ?').pluck().get(CAFE)).toBe(1)
        expect(d.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(d.prepare('SELECT COUNT(*) FROM trash WHERE block_id = ? OR root_id = ?').pluck().get(cafeCopy, cafeCopy))
      })
    })
  }

  it('a copy trashed by a Delete of its own row keeps out of a Restore of the Template row above it', () => {
    withCtx((ctx) => {
      const d = ctx.db
      const { row, inner } = templateRow(ctx)
      const websiteInner = copyUnder(d, copyUnder(d, WEBSITE, row), inner)
      // The inner row deleted first: its copies go with it.
      deleteRendering(ctx, placementOf(d, inner, row))
      expect(trashedIn(d, websiteInner)).toBe(true)
      // Then the row above it, and back: the inner row stays in the trash, and its copies with it.
      deleteRendering(ctx, placementOf(d, row, TEMPLATE))
      restoreBlock(ctx, row)
      expect(trashedIn(d, copyUnder(d, WEBSITE, row))).toBe(false)
      expect(trashedIn(d, inner)).toBe(true)
      expect(trashedIn(d, websiteInner)).toBe(true)
      // Its own Restore brings them back.
      restoreBlock(ctx, inner)
      expect(trashedIn(d, websiteInner)).toBe(false)
    })
  })
})

// Restoring a field whose name a live field took meanwhile left two live
// fields of one name (backlog #1375). The one back takes the first free
// `<name> 2`, `<name> 3`, as you chose on 2026-12-09; its rows follow, and a
// saved search keeps naming the live field.
describe('a field back from the trash under a name a live field took', () => {
  const HOME = '00000000-0000-0000-0000-000000000008'
  const GIG = 'f1375000-0000-4000-a000-000000000001'
  const TALK = 'f1375000-0000-4000-a000-000000000002'
  const SEARCH = 'f1375000-0000-4000-a000-000000000003'
  const SOURCE =
    `* Root\n${headingDrawer('00000000-0000-0000-0000-000000000001')}` +
    `** Home\n${headingDrawer(HOME)}*** Gig\n${headingDrawer(GIG)}*** Talk\n${headingDrawer(TALK)}*** Upcoming\n${headingDrawer(SEARCH)}` +
    `** Properties\n${headingDrawer('00000000-0000-0000-0000-000000000005')}`
  const QUERY = JSON.stringify({ kind: 'property', key: 'Venue', op: 'is-set' })

  function withCtx(fn: (ctx: Ctx) => void): void {
    const tmp = mkdtempSync(join(tmpdir(), 'aleph-trash-field-name-'))
    try {
      const tdb = openDatabase(tmp)
      try {
        loadWorkspace(tdb, SOURCE)
        tdb.prepare('INSERT INTO block_search_queries (block_id, query_json, updated_at) VALUES (?, ?, 0)').run(SEARCH, QUERY)
        fn({ db: tdb, requestOrgSync: () => {} })
      } finally {
        tdb.close()
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }

  const liveNames = (d: Database) =>
    d
      .prepare('SELECT b.content FROM property_definitions pd JOIN blocks b ON b.id = pd.id WHERE pd.id NOT IN (SELECT block_id FROM trash) ORDER BY b.content')
      .pluck()
      .all()
  const keysOf = (d: Database, id: string) => d.prepare('SELECT key FROM block_properties WHERE property_id = ?').pluck().all(id)
  const venueOn = (ctx: Ctx, row: string, name = 'Venue'): string => {
    const id = createPropertyDefinition(ctx, name, 'free', false).id
    addPropertyValue(ctx, { id: fieldRowId(row, id), blockId: row, propertyId: id }, 'Hall', null)
    return id
  }

  it('takes the first free name, its rows follow it, and a saved search keeps naming the live field', () => {
    withCtx((ctx) => {
      const d = ctx.db
      const first = venueOn(ctx, GIG)
      trashBlock(ctx, first)
      const second = venueOn(ctx, TALK)
      trashBlock(ctx, second)
      const live = createPropertyDefinition(ctx, 'Venue', 'free', false).id

      restoreBlock(ctx, first)
      expect(liveNames(d)).toEqual(['Venue', 'Venue 2'])
      expect(keysOf(d, first)).toEqual(['Venue 2'])
      restoreBlock(ctx, second)
      expect(liveNames(d)).toEqual(['Venue', 'Venue 2', 'Venue 3'])
      expect(keysOf(d, second)).toEqual(['Venue 3'])
      expect(d.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(live)).toBe('Venue')
      expect(d.prepare('SELECT query_json FROM block_search_queries WHERE block_id = ?').pluck().get(SEARCH)).toBe(QUERY)
    })
  })

  it('passes a name a holder already holds as a field of its own', () => {
    withCtx((ctx) => {
      const d = ctx.db
      const first = venueOn(ctx, GIG)
      trashBlock(ctx, first)
      createPropertyDefinition(ctx, 'Venue', 'free', false)
      d.prepare("INSERT INTO block_properties (id, block_id, key, value, source, property_id, created_at, updated_at) VALUES ('loose', ?, 'Venue 2', '', 'adhoc', NULL, 0, 0)").run(GIG)

      restoreBlock(ctx, first)
      expect(keysOf(d, first)).toEqual(['Venue 3'])
    })
  })

  it('keeps its name when no live field has it', () => {
    withCtx((ctx) => {
      const d = ctx.db
      const first = venueOn(ctx, GIG)
      trashBlock(ctx, first)
      restoreBlock(ctx, first)
      expect(liveNames(d)).toEqual(['Venue'])
      expect(keysOf(d, first)).toEqual(['Venue'])
    })
  })
})

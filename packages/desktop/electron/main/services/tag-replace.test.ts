// Replacing a tag with another (docs/plans/tag-deletion.md, Replace with
// another tag): each part of the merge, from one write.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import type { Ctx } from './context.js'
import { getSearchQuery } from './search-queries.js'
import { getClippingsTag } from './tag-clippings.js'
import { parentsOf } from './tag-lineage.js'
import { renameTag } from './tag-edits.js'
import { updateBlock } from './block-edits.js'
import { findOrCreateTagBlock } from './tag-blocks.js'
import { addPropertyValue } from './block-properties.js'
import { createPropertyDefinition } from './property-definitions.js'
import { fieldRowId } from './tag-fields.js'
import { getTagChildTag, setTagChildTag } from './tag-children.js'
import { replaceTag } from './tag-replace.js'

const STAMP = '[2026-10-19 Mon 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ALBUM = 'tr000000-0000-4000-a000-000000000001'
const DISCO = 'tr000000-0000-4000-a000-000000000002'
const LIVE = 'tr000000-0000-4000-a000-000000000003'
const TEMPLATE = 'tr000000-0000-4000-a000-000000000004'
const TRACKS = 'tr000000-0000-4000-a000-000000000005'
const ONE = 'tr000000-0000-4000-a000-000000000011'
const TWO = 'tr000000-0000-4000-a000-000000000012'
const COPY_ONE = 'tr000000-0000-4000-a000-000000000021'
const COPY_TWO = 'tr000000-0000-4000-a000-000000000022'
const SEARCH = 'tr000000-0000-4000-a000-000000000031'
const LINK = 'tr000000-0000-4000-a000-000000000032'

// Album one carries #album, with an unedited copy of its Template; Album
// two carries #album and #disco, its copy edited. A search node finds
// #album or #disco; #live extends #album; a row links #album's block; and
// #album is the tag every trail takes.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** Album one  :album:
${drawer(ONE)}**** Track list
${drawer(COPY_ONE, `:TEMPLATE_TAG: album\n:TEMPLATE_SOURCE: ${TRACKS}\n`)}*** Album two  :album:disco:
${drawer(TWO)}**** Track list, with my notes
${drawer(COPY_TWO, `:TEMPLATE_TAG: album\n:TEMPLATE_SOURCE: ${TRACKS}\n`)}*** Records
${drawer(SEARCH, ':KIND: search\n:QUERY: {"filter":{"kind":"tag","op":"has-any","tags":["album","disco"]}}\n')}*** See [[id:${ALBUM}][album]] for the list
${drawer(LINK)}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}*** album
${drawer(ALBUM, ':COLOR: red\n:CLIPPINGS: on\n')}**** Template
${drawer(TEMPLATE, ':KIND: template\n')}***** Track list
${drawer(TRACKS)}*** disco
${drawer(DISCO, ':COLOR: blue\n')}*** live
${drawer(LIVE, ':EXTENDS: album\n')}`

let dir: string | null = null
afterEach(() => {
  if (dir !== null) rmSync(dir, { recursive: true, force: true })
  dir = null
})

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  dir = mkdtempSync(join(tmpdir(), 'aleph-tag-replace-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, ORG)
    return fn({ db, requestOrgSync: () => {} })
  } finally {
    db.close()
  }
}

const tagsOf = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ? ORDER BY tag').pluck().all(id) as string[]
const trashed = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').pluck().get(id) !== undefined
const contentOf = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string

describe('replaceTag', () => {
  it('puts the new tag on every carrier, once, and deletes the old', () => {
    withCtx((ctx) => {
      const r = replaceTag(ctx, 'album', 'disco')
      expect(tagsOf(ctx, ONE)).toEqual(['disco'])
      expect(tagsOf(ctx, TWO)).toEqual(['disco'])
      expect(r.added.map((a) => a.blockId)).toEqual([ONE])
      expect(trashed(ctx, ALBUM)).toBe(true)
      expect(r.deleted.carriers.sort()).toEqual([ONE, TWO].sort())
    })
  })

  it('trashes an unedited copy of the old Template and keeps an edited one as the row’s own', () => {
    withCtx((ctx) => {
      const r = replaceTag(ctx, 'album', 'disco')
      expect(r.copiesTrashed).toEqual([COPY_ONE])
      expect(trashed(ctx, COPY_ONE)).toBe(true)
      expect(trashed(ctx, COPY_TWO)).toBe(false)
      expect(r.marksCleared).toEqual([{ blockId: COPY_TWO, tag: 'album', sourceId: TRACKS }])
      expect(ctx.db.prepare('SELECT template_tag FROM blocks WHERE id = ?').pluck().get(COPY_TWO)).toBeNull()
    })
  })

  it('rewrites a search naming the old tag, once, and re-points a tag that extended it', () => {
    withCtx((ctx) => {
      replaceTag(ctx, 'album', 'disco')
      expect(getSearchQuery(ctx, SEARCH)?.filter).toEqual({ kind: 'tag', op: 'has-any', tags: ['disco'] })
      expect(parentsOf(ctx.db, LIVE)).toEqual(['disco'])
    })
  })

  it('points a link at the new tag’s block and moves the clippings mark to it', () => {
    withCtx((ctx) => {
      replaceTag(ctx, 'album', 'disco')
      expect(contentOf(ctx, LINK)).toBe(`See [[id:${DISCO}][disco]] for the list`)
      expect(getClippingsTag(ctx)?.tagId).toBe(DISCO)
    })
  })

  it('makes a tag typed as a new name, and leaves a file that loads to the same', () => {
    withCtx((ctx) => {
      replaceTag(ctx, 'album', 'vinyl')
      expect(tagsOf(ctx, ONE)).toEqual(['vinyl'])
      expect(tagsOf(ctx, TWO)).toEqual(['disco', 'vinyl'])
      const text = serializeWorkspace(ctx.db)
      expect(text).not.toMatch(/:album:/)
      const againDir = mkdtempSync(join(tmpdir(), 'aleph-tag-replace-again-'))
      const again = openDatabase(againDir)
      try {
        loadWorkspace(again, text)
        expect(serializeWorkspace(again)).toBe(text)
      } finally {
        again.close()
        rmSync(againDir, { recursive: true, force: true })
      }
    })
  })

  // A rename onto another tag's name joins them, once asked (your answer of
  // 2026-11-18, `commitTagName`): the other is replaced with this one, which
  // then takes the name. Its undo renames this one back before the other
  // comes back from the trash, which must come back as itself.
  it('joins on a rename: #disco renamed album takes #album’s rows, and its undo leaves the trashed #album its name', () => {
    withCtx((ctx) => {
      replaceTag(ctx, 'album', 'disco')
      renameTag(ctx, 'disco', 'album')
      expect(tagsOf(ctx, ONE)).toEqual(['album'])
      expect(tagsOf(ctx, TWO)).toEqual(['album'])
      expect(contentOf(ctx, DISCO)).toBe('album')
      expect(trashed(ctx, ALBUM)).toBe(true)
      // The undo's first part: this tag named as it was.
      renameTag(ctx, 'album', 'disco')
      expect(contentOf(ctx, DISCO)).toBe('disco')
      expect(contentOf(ctx, ALBUM)).toBe('album')
    })
  })

  // The join as the window once ran it (2026-11-18): the tag's block saved on
  // part of the new name as it was typed, so the replace found no tag of its
  // name and made one, which the rename then named as the other. The rename
  // leaves one tag of the name, whatever the steps.
  it('leaves one tag of a name after a rename, whatever ran before it', () => {
    withCtx((ctx) => {
      updateBlock(ctx, DISCO, 'al', null)
      replaceTag(ctx, 'album', 'disco')
      updateBlock(ctx, DISCO, 'album', null)
      renameTag(ctx, 'disco', 'album')
      const live = ctx.db
        .prepare(
          "SELECT b.id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = '00000000-0000-0000-0000-000000000004' AND b.content = 'album' AND b.id NOT IN (SELECT block_id FROM trash)",
        )
        .pluck()
        .all()
      expect(live).toEqual([DISCO])
      expect(tagsOf(ctx, ONE)).toEqual(['album'])
      expect(tagsOf(ctx, TWO)).toEqual(['album'])
      expect(contentOf(ctx, DISCO)).toBe('album')
    })
  })

  // A field whose values pick tags holds the old tag's block (MB15): the
  // value names the new tag after the replace, its label with it.
  it('rebinds a field value that picks the old tag’s block to the new tag', () => {
    withCtx((ctx) => {
      const def = createPropertyDefinition(ctx, 'related', 'free', true).id
      addPropertyValue(ctx, { id: fieldRowId(ONE, def), blockId: ONE, propertyId: def }, 'album', ALBUM)
      addPropertyValue(ctx, { id: fieldRowId(ONE, def), blockId: ONE, propertyId: def }, 'live', LIVE)
      const r = replaceTag(ctx, 'album', 'disco')
      expect(r.values).toHaveLength(1)
      expect(r.values[0]).toMatchObject({ oldRefBlockId: ALBUM, newRefBlockId: DISCO, newLabel: 'disco' })
      const refs = ctx.db
        .prepare(
          'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? ORDER BY v.position',
        )
        .pluck()
        .all(ONE)
      expect(refs).toEqual([DISCO, LIVE])
    })
  })

  // The tag a row made under a carrier takes (MB15): a tag whose children
  // took the old one takes the new, and the new takes the old one's own.
  it('hands the old tag’s child tag to the new tag, and re-points the tags whose children took the old one', () => {
    withCtx((ctx) => {
      setTagChildTag(ctx, ALBUM, LIVE)
      const r = replaceTag(ctx, 'album', 'disco')
      expect(getTagChildTag(ctx, DISCO)?.tagId).toBe(LIVE)
      expect(r.childTags).toEqual([{ tagId: DISCO, before: null, after: LIVE }])
    })
  })

  it('keeps the new tag’s own child tag, and re-points a tag whose children took the old tag', () => {
    withCtx((ctx) => {
      const jazz = findOrCreateTagBlock(ctx, 'jazz', Date.UTC(2026, 9, 19, 9))
      setTagChildTag(ctx, ALBUM, LIVE)
      setTagChildTag(ctx, DISCO, jazz)
      setTagChildTag(ctx, LIVE, ALBUM)
      const r = replaceTag(ctx, 'album', 'disco')
      expect(getTagChildTag(ctx, DISCO)?.tagId).toBe(jazz)
      expect(getTagChildTag(ctx, LIVE)?.tagId).toBe(DISCO)
      expect(r.childTags).toEqual([{ tagId: LIVE, before: ALBUM, after: DISCO }])
    })
  })

  it('refuses a tag replacing itself, or one that doesn’t exist', () => {
    withCtx((ctx) => {
      expect(() => replaceTag(ctx, 'album', 'album')).toThrow(/A tag can’t replace itself/)
      expect(() => replaceTag(ctx, 'nothing', 'disco')).toThrow(/NotFound: #nothing/)
    })
  })
})

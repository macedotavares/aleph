// Tag colours at the write sites (docs/plans/tag-colours.md): a tag takes
// a colour when it comes to exist, a read never writes, and the picker's
// choice reaches the file.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { addTag, createBlock, deleteTag, renameTag, updateBlock } from './blocks.js'
import type { Ctx } from './context.js'
import { ensureTagColors, listTagColors, setTagColor } from './tag-colors.js'
import { restoreBlock } from './trash.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const TAGS = '00000000-0000-0000-0000-000000000004'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const BOOK = 'bb000000-0000-4000-a000-000000000001'
const STAMP = '[2026-09-29 Tue 23:40]'

/** One tag, `book`, with a colour; one note, untagged. */
const SOURCE =
  `* Root\n:PROPERTIES:\n:ID: 00000000-0000-0000-0000-000000000001\n:CREATED: ${STAMP}\n:END:\n` +
  `** Library\n:PROPERTIES:\n:ID: ${LIBRARY}\n:CREATED: ${STAMP}\n:END:\n` +
  `*** A note\n:PROPERTIES:\n:ID: ${NOTE}\n:CREATED: ${STAMP}\n:END:\n` +
  `** Tags\n:PROPERTIES:\n:ID: ${TAGS}\n:CREATED: ${STAMP}\n:END:\n` +
  `*** book\n:PROPERTIES:\n:ID: ${BOOK}\n:CREATED: ${STAMP}\n:COLOR: teal\n:END:\n`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagcolors-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function colourOf(ctx: Ctx, tag: string): string | undefined {
  return listTagColors(ctx).find(c => c.tag === tag)?.color
}

/** A blank row typed at the end of the Tags outline. */
function blankTagRow(ctx: Ctx): string {
  const last = ctx.db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(TAGS) as
    | string
    | null
  return createBlock(ctx, '', null, TAGS, generateKeyBetween(last, null)).block.id
}

describe('a tag takes a colour when it comes to exist', () => {
  it('through addTag of a new tag; an existing tag keeps its own', () => {
    withCtx((ctx) => {
      const { tagBlockCreated } = addTag(ctx, NOTE, 'novel')
      expect(tagBlockCreated).not.toBeNull()
      // After teal, the walk goes on to magenta.
      expect(colourOf(ctx, 'novel')).toBe('magenta')
      addTag(ctx, NOTE, 'book')
      expect(colourOf(ctx, 'book')).toBe('teal')
    })
  })

  it('through a blank Tags row being named', () => {
    withCtx((ctx) => {
      const row = blankTagRow(ctx)
      // A blank row is no tag yet, and gets nothing.
      expect(listTagColors(ctx).map(c => c.tag)).toEqual(['book'])
      updateBlock(ctx, row, 'recipe', null)
      expect(colourOf(ctx, 'recipe')).toBe('magenta')
      // Naming it again is a rename, and the colour stays.
      updateBlock(ctx, row, 'recipes', null)
      expect(colourOf(ctx, 'recipes')).toBe('magenta')
    })
  })

  it('through renameTag naming a blank Tags row', () => {
    withCtx((ctx) => {
      blankTagRow(ctx)
      renameTag(ctx, '', 'recipe')
      expect(colourOf(ctx, 'recipe')).toBe('magenta')
    })
  })

  it('through a restore of a tag whose row is gone', () => {
    withCtx((ctx) => {
      deleteTag(ctx, 'book')
      ctx.db.prepare('DELETE FROM tag_colors WHERE tag_id = ?').run(BOOK)
      restoreBlock(ctx, BOOK)
      expect(colourOf(ctx, 'book')).toBe('neutral')
    })
  })
})

describe('listTagColors', () => {
  it('leaves out a deleted tag, and undo brings its colour back', () => {
    withCtx((ctx) => {
      addTag(ctx, NOTE, 'novel')
      deleteTag(ctx, 'book')
      expect(listTagColors(ctx)).toEqual([{ tagId: expect.any(String), tag: 'novel', color: 'magenta' }])
      restoreBlock(ctx, BOOK)
      expect(colourOf(ctx, 'book')).toBe('teal')
    })
  })
})

describe('setTagColor', () => {
  it('writes the choice, which the next save carries', () => {
    let synced = 0
    withCtx((ctx) => {
      const c = { ...ctx, requestOrgSync: () => { synced += 1 } }
      setTagColor(c, BOOK, 'pink')
      expect(colourOf(c, 'book')).toBe('pink')
      expect(serializeWorkspace(c.db)).toContain(`:ID: ${BOOK}\n:CREATED: ${STAMP}\n:COLOR: pink\n`)
    })
    expect(synced).toBe(1)
  })

  it('takes a colour of your own, as the drawer keeps it, and the next tag still walks the twelve', () => {
    withCtx((ctx) => {
      setTagColor(ctx, BOOK, '#3A7BD5')
      expect(colourOf(ctx, 'book')).toBe('#3a7bd5')
      expect(serializeWorkspace(ctx.db)).toContain(':COLOR: #3a7bd5\n')
      // A colour of your own counts against none of the twelve.
      expect(() => ensureTagColors(ctx.db)).not.toThrow()
    })
  })

  it('refuses a name outside the twelve, and a block that is not a tag', () => {
    withCtx((ctx) => {
      expect(() => setTagColor(ctx, BOOK, 'salmon')).toThrow(/not a tag colour/)
      expect(() => setTagColor(ctx, NOTE, 'pink')).toThrow(/NotFound/)
      expect(colourOf(ctx, 'book')).toBe('teal')
    })
  })
})

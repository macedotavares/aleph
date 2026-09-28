// A tag block's name stays in Org form.
//
// The Tags outline shows a tag's `_` as a space (`displayTagName`). From
// 2026-09-27, Enter at the end of a tag's row saved that spaced form into the
// tag block: the carriers kept `recipe_book`, the block said `recipe book`,
// fields added then bound to the spaced name (so the tagged nodes got none),
// and the next load made a second, empty `recipe_book` block for the
// carriers, which showed as the tag twice in the Tags list.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-09-28 Mon 09:00]'
const SERVINGS = 'a1000000-0000-4000-a000-000000000011'
const SPACED = 'b1000000-0000-4000-a000-000000000001'
const TWIN = 'b1000000-0000-4000-a000-000000000002'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`

const HEAD = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Library
${drawer('00000000-0000-0000-0000-000000000002')}*** Pancakes  :recipe_book:
${drawer('aa000000-0000-4000-a000-000100000001')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}`

const TAIL = `** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** servings
${drawer(SERVINGS, ':TYPE: number\n:MULTI: false\n')}`

/** The shape the bug left: the spaced block holds the fields, the twin is bare. */
const HIT = `${HEAD}*** recipe book
${drawer(SPACED)}**** Fields
${drawer('cc000000-0000-4000-a000-000000000001', ':KIND: fields\n')}***** [[ref:${SERVINGS}][servings]]
*** recipe_book
${drawer(TWIN)}${TAIL}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagname-'))
  try {
    const db = openDatabase(dir)
    try {
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Live tag blocks under the Tags anchor, by name. */
function tagBlocks(ctx: Ctx): Array<{ id: string; content: string }> {
  return ctx.db
    .prepare(
      'SELECT b.id, b.content FROM blocks b JOIN placements p ON p.block_id = b.id ' +
        'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY b.content',
    )
    .all('00000000-0000-0000-0000-000000000004') as Array<{ id: string; content: string }>
}

describe('a tag block keeps its Org name', () => {
  it('stores the Org form when the row saves its displayed text', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}*** recipe_book\n${drawer(TWIN)}${TAIL}`)
      updateBlock(ctx, TWIN, 'recipe book', null)
      expect(tagBlocks(ctx)).toEqual([{ id: TWIN, content: 'recipe_book' }])
    })
  })

  it('keeps a name that folds to nothing as typed', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, `${HEAD}*** recipe_book\n${drawer(TWIN)}${TAIL}`)
      updateBlock(ctx, TWIN, '!!!', null)
      expect(tagBlocks(ctx)).toEqual([{ id: TWIN, content: '!!!' }])
    })
  })

  it('repairs a workspace already hit: one tag, with its fields, bound where the carriers are', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, HIT)
      expect(tagBlocks(ctx)).toEqual([{ id: SPACED, content: 'recipe_book' }])
      const bound = ctx.db.prepare('SELECT tag, property_id FROM tag_properties').all()
      expect(bound).toEqual([{ tag: 'recipe_book', property_id: SERVINGS }])

      const out = serializeWorkspace(ctx.db)
      expect(out).not.toContain('recipe book')
      expect(out.match(/^\*+ recipe_book$/gm)).toHaveLength(1)
    })
  })

  it('leaves both alone when the twin holds something of its own', () => {
    const twinWithRow = HIT.replace(`*** recipe_book\n${drawer(TWIN)}`, `*** recipe_book\n${drawer(TWIN)}**** a note row\n`)
    withCtx((ctx) => {
      loadWorkspace(ctx.db, twinWithRow)
      expect(tagBlocks(ctx).map(t => t.content)).toEqual(['recipe book', 'recipe_book'])
    })
  })
})

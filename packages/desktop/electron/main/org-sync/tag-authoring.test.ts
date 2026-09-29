// A tag's Fields and Template can be made from inside the app.
//
// docs/plans/tag-property-creation.md, stage S3. Before it, nothing in the
// app created either container: a new tag opened onto an empty page, and a
// block typed and named "Fields" was an ordinary block that the next load
// swept into Template and copied onto every tagged block. Decisions C1
// (labelled add rows), C2 (a plain row under a tag goes into Template), C3
// (typing "Fields" / "Template" makes the container) and C4 (tag names are
// canonical, and a rename is a rename).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { addTag, createBlock, getTagContainer, renameTag, updateBlock } from '../services/blocks.js'
import { getChildren, movePlacement } from '../services/placements.js'
import {
  addTagSlotRow,
  promoteTagChild,
  settleTagChild,
  tagChildPromotions,
  unsettleTagChild,
} from '../services/tag-containers.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { withoutPropertyDrawers } from './test-support.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const TAGS = '00000000-0000-0000-0000-000000000004'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const AUTHOR = 'a1000000-0000-4000-a000-000000000001'
const BOOK = 'bb000000-0000-4000-a000-000000000001'
const RECIPE = 'bb000000-0000-4000-a000-000000000002'
const FIELDS = 'cc000000-0000-4000-a000-000000000001'
const TEMPLATE = 'cc000000-0000-4000-a000-000000000002'
const SWEPT = 'cc000000-0000-4000-a000-000000000003'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const PASTA = 'aa000000-0000-4000-a000-000000000002'
const STAMP = '[2026-09-24 Thu 09:00]'

/**
 * `book` has Fields binding `author`, and a Template holding a plain block
 * named "Fields" — the shape ACME.org's `etiqueta` was left in. `recipe` is
 * bare, and `Pasta` carries it. Tag blocks get an :ID: here only so the
 * tests can name them; the serializer drops it.
 */
const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: ${LIBRARY}
:CREATED: ${STAMP}
:END:
*** A note
:PROPERTIES:
:ID: ${NOTE}
:CREATED: ${STAMP}
:END:
*** Pasta  :recipe:
:PROPERTIES:
:ID: ${PASTA}
:CREATED: ${STAMP}
:END:
** Tags
:PROPERTIES:
:ID: ${TAGS}
:CREATED: ${STAMP}
:END:
*** book
:PROPERTIES:
:ID: ${BOOK}
:CREATED: ${STAMP}
:END:
**** Fields
:PROPERTIES:
:ID: ${FIELDS}
:CREATED: ${STAMP}
:KIND: fields
:END:
***** [[ref:${AUTHOR}][author]]
**** Template
:PROPERTIES:
:ID: ${TEMPLATE}
:CREATED: ${STAMP}
:KIND: template
:END:
***** Fields
:PROPERTIES:
:ID: ${SWEPT}
:CREATED: ${STAMP}
:END:
****** publisher
*** recipe
:PROPERTIES:
:ID: ${RECIPE}
:CREATED: ${STAMP}
:END:
** Properties
:PROPERTIES:
:ID: ${PROPERTIES}
:CREATED: ${STAMP}
:END:
*** author
:PROPERTIES:
:ID: ${AUTHOR}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: false
:END:
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tagauthoring-'))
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

function names(ctx: Ctx, parentId: string): string[] {
  return getChildren(ctx, parentId).map(c => c.block.content)
}

function bindings(ctx: Ctx, tag: string): string[] {
  return (
    ctx.db
      .prepare(
        'SELECT b.content FROM tag_properties tp JOIN blocks b ON b.id = tp.property_id ' +
          'WHERE tp.tag = ? ORDER BY tp.position',
      )
      .pluck()
      .all(tag) as string[]
  )
}

function kindOf(ctx: Ctx, id: string): string | null {
  return ctx.db.prepare('SELECT kind FROM blocks WHERE id = ?').pluck().get(id) as string | null
}

/** A row typed on `parentId`, as the outliner makes one: empty, then named. */
function typeOn(ctx: Ctx, parentId: string, name: string, children: string[] = []) {
  const last = ctx.db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(parentId) as
    | string
    | null
  const row = createBlock(ctx, '', null, parentId, generateKeyBetween(last, null))
  updateBlock(ctx, row.block.id, name, null)
  let key: string | null = null
  for (const c of children) {
    key = generateKeyBetween(key, null)
    const child = createBlock(ctx, '', null, row.block.id, key)
    updateBlock(ctx, child.block.id, c, null)
  }
  return row
}

describe('+ Add field / + Add template content (C1)', () => {
  it('a bare tag writes nothing until one is used', () => {
    const text = withCtx(ctx => serializeWorkspace(ctx.db))
    expect(withoutPropertyDrawers(text)).toMatch(/\*\*\*\* recipe\n\*\*\* Properties/)
  })

  it('makes the container on first use and reuses it after', () => {
    const [first, second, text] = withCtx((ctx) => {
      const a = addTagSlotRow(ctx, RECIPE, 'fields')
      const b = addTagSlotRow(ctx, RECIPE, 'fields')
      updateBlock(ctx, a.row.block.id, 'servings', null)
      return [a, b, serializeWorkspace(ctx.db)] as const
    })
    expect(first.containerCreated).toBe(true)
    expect(second.containerCreated).toBe(false)
    expect(second.containerId).toBe(first.containerId)
    expect(withoutPropertyDrawers(text)).toMatch(/\*\*\*\* recipe\n\*\*\*\*\* Fields\n/)
    expect(text).toMatch(/\*\*\*\*\* Fields\n:PROPERTIES:\n:ID: [^\n]+\n:CREATED: [^\n]+\n:UPDATED: [^\n]+\n:KIND: fields\n/)
  })

  it('refuses a block that is not a tag', () => {
    withCtx((ctx) => {
      expect(() => addTagSlotRow(ctx, NOTE, 'fields')).toThrow(/Not a tag/)
    })
  })
})

describe('a row typed directly on a tag (C2, C3)', () => {
  it('named "Fields" on a tag without one, it becomes Fields and binds its rows', () => {
    const [receipt, kinds, bound, left] = withCtx((ctx) => {
      const row = typeOn(ctx, RECIPE, 'Fields', ['servings', 'cuisine'])
      const r = settleTagChild(ctx, row.block.id)!
      return [r, kindOf(ctx, row.block.id), bindings(ctx, 'recipe'), names(ctx, RECIPE)] as const
    })
    expect(receipt.kind).toBe('promoted')
    expect(kinds).toBe('fields')
    expect(bound).toEqual(['servings', 'cuisine'])
    expect(left).toEqual(['Fields'])
  })

  it('leaves a row with its own subtree unbound', () => {
    const bound = withCtx((ctx) => {
      const row = typeOn(ctx, RECIPE, 'fields', ['servings', 'a note'])
      const note = getChildren(ctx, row.block.id).find(c => c.block.content === 'a note')!
      createBlock(ctx, 'detail', null, note.block.id, 'a0')
      settleTagChild(ctx, row.block.id)
      return bindings(ctx, 'recipe')
    })
    expect(bound).toEqual(['servings'])
  })

  it('any other name goes into Template, seeding the tagged blocks; undo puts it back', () => {
    withCtx((ctx) => {
      const row = typeOn(ctx, RECIPE, 'Ingredients')
      const receipt = settleTagChild(ctx, row.block.id)!
      expect(receipt.kind).toBe('moved')
      const template = getTagContainer(ctx, RECIPE, 'template')!
      expect(names(ctx, template)).toEqual(['Ingredients'])
      expect(names(ctx, PASTA)).toEqual(['Ingredients'])

      unsettleTagChild(ctx, receipt)
      expect(names(ctx, RECIPE)).toEqual(['Ingredients'])
      expect(getTagContainer(ctx, RECIPE, 'template')).toBeNull()
      expect(names(ctx, PASTA)).toEqual([])
    })
  })

  it('"Fields" on a tag that has Fields is ordinary template content', () => {
    const receipt = withCtx(ctx => settleTagChild(ctx, typeOn(ctx, BOOK, 'Fields').block.id))
    expect(receipt?.kind).toBe('moved')
  })

  it('a named row created on a tag goes straight into Template; an empty one waits', () => {
    withCtx((ctx) => {
      createBlock(ctx, 'Method', null, RECIPE, 'a5')
      const template = getTagContainer(ctx, RECIPE, 'template')!
      expect(names(ctx, template)).toEqual(['Method'])
      createBlock(ctx, '', null, RECIPE, 'a6')
      expect(names(ctx, RECIPE)).toEqual(['Template', ''])
    })
  })
})

describe('Turn into Fields for a block already swept into Template', () => {
  it('lifts it out of Template as the tag’s Fields, and undo puts it back', () => {
    withCtx((ctx) => {
      // `book` has Fields already; take it away to make the swept block
      // eligible, as in ACME.org's `etiqueta`.
      ctx.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run(FIELDS)
      expect(tagChildPromotions(ctx, SWEPT)).toEqual(['fields'])
      addTag(ctx, NOTE, 'book')
      expect(names(ctx, NOTE)).toEqual(['Fields'])

      const receipt = promoteTagChild(ctx, SWEPT, 'fields')
      expect(names(ctx, BOOK)).toEqual(['Template', 'Fields'])
      expect(kindOf(ctx, SWEPT)).toBe('fields')
      expect(bindings(ctx, 'book')).toEqual(['publisher'])
      // Its copy on the tagged block was template content; it is not now.
      expect(names(ctx, NOTE)).toEqual([])

      unsettleTagChild(ctx, receipt)
      expect(names(ctx, TEMPLATE)).toEqual(['Fields'])
      expect(kindOf(ctx, SWEPT)).toBeNull()
      expect(bindings(ctx, 'book')).toEqual([])
    })
  })

  it('offers nothing where the tag already has the container', () => {
    withCtx((ctx) => {
      expect(tagChildPromotions(ctx, SWEPT)).toEqual([])
      expect(tagChildPromotions(ctx, NOTE)).toEqual([])
    })
  })
})

describe('moves onto a tag', () => {
  it('a "Fields" row Tabbed under a tag without Fields stays on it, and leaving it makes it Fields', () => {
    withCtx((ctx) => {
      // Typed at tag level, beside the tags, then moved under `recipe`.
      const row = typeOn(ctx, TAGS, 'Fields')
      movePlacement(ctx, row.placement!.id, RECIPE, 'a5')
      // A row at tag level is a tag, so its name is stored lowercase.
      expect(names(ctx, RECIPE)).toEqual(['fields'])
      expect(getTagContainer(ctx, RECIPE, 'template')).toBeNull()

      expect(settleTagChild(ctx, row.block.id)?.kind).toBe('promoted')
      expect(getTagContainer(ctx, RECIPE, 'fields')).toBe(row.block.id)
      expect(names(ctx, RECIPE)).toEqual(['Fields'])
    })
  })

  it('a block dragged onto a tag goes into its Template', () => {
    withCtx((ctx) => {
      const pid = getChildren(ctx, LIBRARY).find(c => c.block.id === NOTE)!.placement.id
      movePlacement(ctx, pid, RECIPE, 'a5')
      expect(names(ctx, getTagContainer(ctx, RECIPE, 'template')!)).toEqual(['A note'])
    })
  })

  it('refuses Shift+Tab out of Template and a field out of Fields', () => {
    withCtx((ctx) => {
      const swept = getChildren(ctx, TEMPLATE)[0]!.placement.id
      expect(() => movePlacement(ctx, swept, BOOK, 'zz')).toThrow(/stays in Template/)
      const field = getChildren(ctx, FIELDS)[0]!.placement.id
      expect(() => movePlacement(ctx, field, BOOK, 'zz')).toThrow(/stays in its tag/)
    })
  })
})

describe('tag names (C4)', () => {
  it('a tag row cannot take another tag’s name', () => {
    withCtx((ctx) => {
      expect(() => updateBlock(ctx, RECIPE, 'book', null)).toThrow(/Tag "book" already exists/)
    })
  })

  it('a rename moves carriers, template copies and the tag row itself', () => {
    withCtx((ctx) => {
      addTag(ctx, NOTE, 'book')
      // Undo's direction: the row still carries the old name.
      renameTag(ctx, 'book', 'novel')
      expect(names(ctx, TAGS)).toContain('novel')
      const tags = ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(NOTE)
      expect(tags).toEqual(['novel'])
      const marks = ctx.db
        .prepare("SELECT COUNT(*) FROM blocks WHERE template_tag = 'book'")
        .pluck()
        .get()
      expect(marks).toBe(0)
    })
  })
})

describe('the file is stable', () => {
  it('is byte-stable after authoring through every path', () => {
    const [once, twice] = withCtx((ctx) => {
      addTagSlotRow(ctx, RECIPE, 'template')
      settleTagChild(ctx, typeOn(ctx, RECIPE, 'Fields', ['servings']).block.id)
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      return [first, serializeWorkspace(ctx.db)] as const
    })
    expect(twice).toBe(once)
  })
})

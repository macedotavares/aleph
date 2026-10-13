// A tag's Fields and Template, made from inside the app.
//
// docs/plans/tag-property-creation.md, stage S3: C1 (labelled add rows), C2
// (a plain row under a tag goes into Template, whatever its name) and C4
// (tag names are canonical, and a rename is a rename). A tag has its Fields
// from the start (2026-10-13).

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
  settleTagChild,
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
  it('a tag the file gives no Fields takes them at load', () => {
    const text = withCtx(ctx => serializeWorkspace(ctx.db))
    expect(withoutPropertyDrawers(text)).toMatch(/\*\*\*\* recipe\n\*\*\*\*\* Fields\n\*\*\* Properties/)
  })

  it('+ Add field adds a row in Fields; + Add template content makes Template on first use', () => {
    const [field, first, second] = withCtx((ctx) => {
      const field = addTagSlotRow(ctx, RECIPE, 'fields')
      updateBlock(ctx, field.row.block.id, 'servings', null)
      const a = addTagSlotRow(ctx, RECIPE, 'template')
      const b = addTagSlotRow(ctx, RECIPE, 'template')
      return [field, a, b] as const
    })
    expect(field.containerCreated).toBe(false)
    expect(first.containerCreated).toBe(true)
    expect(second.containerCreated).toBe(false)
    expect(second.containerId).toBe(first.containerId)
  })

  it('refuses a block that is not a tag', () => {
    withCtx((ctx) => {
      expect(() => addTagSlotRow(ctx, NOTE, 'fields')).toThrow(/Not a tag/)
    })
  })
})

describe('a row typed directly on a tag (C2, C3)', () => {
  it('named "Fields" or "Template" goes into Template like any other row', () => {
    // Miguel's answer of 2026-10-13: a tag has its Fields from the start,
    // and no name makes a container.
    const [kinds, bound, template, withFields] = withCtx((ctx) => {
      const row = typeOn(ctx, RECIPE, 'Fields', ['servings', 'cuisine'])
      settleTagChild(ctx, row.block.id)
      settleTagChild(ctx, typeOn(ctx, BOOK, 'Template').block.id)
      return [
        kindOf(ctx, row.block.id),
        bindings(ctx, 'recipe'),
        names(ctx, getTagContainer(ctx, RECIPE, 'template')!),
        names(ctx, getTagContainer(ctx, BOOK, 'template')!),
      ] as const
    })
    expect(kinds).toBeNull()
    expect(bound).toEqual([])
    expect(template).toEqual(['Fields'])
    expect(withFields).toContain('Template')
  })

  it('any other name goes into Template, seeding the tagged blocks; undo puts it back', () => {
    withCtx((ctx) => {
      const row = typeOn(ctx, RECIPE, 'Ingredients')
      const receipt = settleTagChild(ctx, row.block.id)!
      const template = getTagContainer(ctx, RECIPE, 'template')!
      expect(names(ctx, template)).toEqual(['Ingredients'])
      expect(names(ctx, PASTA)).toEqual(['Ingredients'])

      unsettleTagChild(ctx, receipt)
      expect(names(ctx, RECIPE)).toEqual(['Fields', 'Ingredients'])
      expect(getTagContainer(ctx, RECIPE, 'template')).toBeNull()
      expect(names(ctx, PASTA)).toEqual([])
    })
  })

  it('a named row created on a tag goes straight into Template; an empty one waits', () => {
    withCtx((ctx) => {
      createBlock(ctx, 'Method', null, RECIPE, 'a5')
      const template = getTagContainer(ctx, RECIPE, 'template')!
      expect(names(ctx, template)).toEqual(['Method'])
      createBlock(ctx, '', null, RECIPE, 'a6')
      expect(names(ctx, RECIPE)).toEqual(['Fields', 'Template', ''])
    })
  })
})

describe('moves onto a tag', () => {
  it('a named row Tabbed under a tag goes into its Template, "Fields" and "Template" too', () => {
    withCtx((ctx) => {
      // Typed at tag level, beside the tags, then moved under `recipe`.
      for (const name of ['Fields', 'Template']) {
        const row = typeOn(ctx, TAGS, name)
        movePlacement(ctx, row.placement!.id, RECIPE, 'a5')
      }
      // A row at tag level is a tag, so its name is stored lowercase.
      expect(names(ctx, getTagContainer(ctx, RECIPE, 'template')!)).toEqual(['fields', 'template'])
      expect(names(ctx, getTagContainer(ctx, RECIPE, 'fields')!)).toEqual([])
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

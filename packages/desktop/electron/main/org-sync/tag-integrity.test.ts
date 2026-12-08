// Tags and their bindings keep their shape through the operations that
// touch them.
//
// docs/plans/tag-property-creation.md, stage S2. Each case below is a defect
// found on 2026-09-24, most of them reproduced live:
//   - `#tag` copied the tag's Fields and Template containers onto the
//     tagged block, as plain blocks named "Fields" and "Template";
//   - five creators gave every new sibling the same position key;
//   - pasting or cloning a definition into Fields left the schema stale,
//     and a field bound in the outline reached tagged blocks only on the
//     next launch;
//   - @-mentioning a property in Fields minted a new one named after the
//     link markup, and typing a trashed property's name bound the trashed
//     one;
//   - "Turn into search node" overwrote a container's kind;
//   - the load pass swept search nodes into Template, and numbered swept
//     rows from a0 on top of existing template content.

import { describe, expect, it } from 'vitest'
import { generateKeyBetween, present } from '@aleph/shared'
import { addTag } from '../services/tag-edits.js'
import { createBlock } from '../services/block-edits.js'
import { addTagProperty } from '../services/tag-schema.js'
import { getTagContainer } from '../services/tag-blocks.js'
import { getBlockProperties } from '../services/block-properties.js'
import { bindTypedFieldRow } from '../services/typed-field-rows.js'
import { getPropertyDefinitions, updatePropertyDefinition } from '../services/property-definitions.js'
import { createPlacement } from '../services/placement-edits.js'
import { getChildren } from '../services/child-rows.js'
import { setBlockKind } from '../services/search.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'
import { withIndex } from '../../../test-support/with-index.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const TAGS = '00000000-0000-0000-0000-000000000004'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const AUTHOR = 'a1000000-0000-4000-a000-000000000001'
const RATING = 'a1000000-0000-4000-a000-000000000002'
const FIELDS = 'cc000000-0000-4000-a000-000000000001'
const TEMPLATE = 'cc000000-0000-4000-a000-000000000002'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const READ = 'aa000000-0000-4000-a000-000000000002'
const STAMP = '[2026-09-24 Thu 09:00]'

/**
 * `book` has both containers, a bound `author` and one line of template
 * content. `A note` is untagged; `Read this` already carries #book.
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
*** Read this  :book:
:PROPERTIES:
:ID: ${READ}
:CREATED: ${STAMP}
:END:
** Tags
:PROPERTIES:
:ID: ${TAGS}
:CREATED: ${STAMP}
:END:
*** book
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
***** Summary
** Properties
:PROPERTIES:
:ID: ${PROPERTIES}
:CREATED: ${STAMP}
:END:
*** author
:PROPERTIES:
:ID: ${AUTHOR}
:CREATED: ${STAMP}
:TYPE: free
:MULTI: false
:END:
*** Rating
:PROPERTIES:
:ID: ${RATING}
:CREATED: ${STAMP}
:TYPE: number
:MULTI: false
:END:
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  return withIndex(null, fn)
}

function childNames(ctx: Ctx, parentId: string): string[] {
  return getChildren(ctx, parentId).map(c => c.block.content)
}

function bindings(ctx: Ctx, tag = 'book'): string[] {
  return ctx.db
    .prepare('SELECT property_id FROM tag_properties WHERE tag = ? ORDER BY position')
    .pluck()
    .all(tag) as string[]
}

/** Does `blockId` carry a property row for `propertyId`, and from where? */
/** The field's source as the block reads it, and whether it has a stored row (P3: an empty one has none). */
function rowSource(ctx: Ctx, blockId: string, propertyId: string): string | undefined {
  const stored = ctx.db
    .prepare('SELECT 1 FROM block_properties WHERE block_id = ? AND property_id = ?')
    .get(blockId, propertyId)
  if (stored !== undefined) return 'stored'
  return getBlockProperties(ctx, blockId).find(p => p.propertyId === propertyId)?.source
}

/** A row typed at the end of `parentId`, as the outliner's add row makes one. */
function typeRow(ctx: Ctx, parentId: string, content: string) {
  const last = ctx.db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(parentId) as
    | string
    | null
  return createBlock(ctx, content, null, parentId, generateKeyBetween(last, null))
}

describe('#tag seeds only template content', () => {
  it('copies the Template container’s children, never the containers', () => {
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      addTag(ctx, NOTE, 'book')
      return childNames(ctx, NOTE)
    })
    expect(names).toEqual(['Summary'])
  })

  it('copies nothing from a tag with no Template', () => {
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      ctx.db.prepare('INSERT INTO trash (block_id, trashed_at) VALUES (?, 0)').run(TEMPLATE)
      addTag(ctx, NOTE, 'book')
      return childNames(ctx, NOTE)
    })
    expect(names).toEqual([])
  })
})

describe('new siblings get their own position', () => {
  it('keeps new tags in creation order across a reload', () => {
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      for (const t of ['alpha', 'beta', 'gamma']) addTag(ctx, NOTE, t)
      const text = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, text)
      return childNames(ctx, TAGS)
    })
    expect(names).toEqual(['book', 'alpha', 'beta', 'gamma'])
  })

  it('puts a new Fields container first and a new Template last', () => {
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      addTag(ctx, NOTE, 'film')
      const film = ctx.db
        .prepare('SELECT p.block_id FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
        .pluck()
        .get(TAGS, 'film') as string
      // A named row typed on the tag goes into a new Template (C2)…
      typeRow(ctx, film, 'a loose note')
      // …and a new Fields still lands before it.
      addTagProperty(ctx, 'film', RATING)
      return childNames(ctx, film)
    })
    expect(names).toEqual(['Fields', 'Template'])
  })

  it('gives each option container its own position', () => {
    const keys = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      typeRow(ctx, AUTHOR, 'a note under author')
      updatePropertyDefinition(ctx, AUTHOR, { valuesMode: 'fixed' })
      return ctx.db.prepare('SELECT position FROM placements WHERE parent_id = ?').pluck().all(AUTHOR) as string[]
    })
    expect(keys.length).toBe(2)
    expect(new Set(keys).size).toBe(2)
  })
})

describe('a binding made in the outline reaches tagged blocks at once', () => {
  it('every tagged block reads a field typed in Fields, and none stores a row', () => {
    const source = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = typeRow(ctx, FIELDS, 'Rating')
      bindTypedFieldRow(ctx, row.block.id)
      return rowSource(ctx, READ, RATING)
    })
    expect(source).toBe('tag')
  })

  it('binds a definition pasted into Fields as a reference', () => {
    const [bound, source] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      createPlacement(ctx, RATING, FIELDS, 'zz', { isReference: true })
      return [bindings(ctx), rowSource(ctx, READ, RATING)] as const
    })
    expect(bound).toEqual([AUTHOR, RATING])
    expect(source).toBe('tag')
  })

  it('unbinds on trash and binds again on restore', () => {
    const [afterTrash, afterRestore] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      trashBlock(ctx, AUTHOR)
      const a = bindings(ctx)
      restoreBlock(ctx, AUTHOR)
      return [a, bindings(ctx)] as const
    })
    expect(afterTrash).toEqual([])
    expect(afterRestore).toEqual([AUTHOR])
  })
})

describe('what a typed row in Fields binds', () => {
  it('a sole link to a property binds that property, minting nothing', () => {
    const [bound, defs] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = typeRow(ctx, FIELDS, `[[id:${RATING}][Rating]]`)
      bindTypedFieldRow(ctx, row.block.id)
      return [bindings(ctx), getPropertyDefinitions(ctx).length] as const
    })
    expect(bound).toEqual([AUTHOR, RATING])
    expect(defs).toBe(2)
  })

  it('a sole link to anything else binds nothing and mints nothing', () => {
    const [result, defs] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = typeRow(ctx, FIELDS, `[[id:${NOTE}][A note]]`)
      return [bindTypedFieldRow(ctx, row.block.id), getPropertyDefinitions(ctx).length] as const
    })
    expect(result).toBeNull()
    expect(defs).toBe(2)
  })

  it('the name of a trashed property mints a new one', () => {
    const bound = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      trashBlock(ctx, RATING)
      const row = typeRow(ctx, FIELDS, 'Rating')
      return bindTypedFieldRow(ctx, row.block.id)
    })
    expect(bound?.defId).not.toBe(RATING)
    expect(bound?.defWasCreated).toBe(true)
  })
})

describe('a container keeps its kind', () => {
  it('refuses to turn Fields, Template or a definition into a search node', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      expect(() => { setBlockKind(ctx, FIELDS, 'search') }).toThrow(/keeps its kind/)
      expect(() => { setBlockKind(ctx, TEMPLATE, null) }).toThrow(/keeps its kind/)
      expect(() => { setBlockKind(ctx, AUTHOR, 'search') }).toThrow(/cannot be turned/)
      expect(getTagContainer(ctx, childIdByName(ctx, TAGS, 'book'), 'fields')).toBe(FIELDS)
    })
  })
})

function childIdByName(ctx: Ctx, parentId: string, name: string): string {
  return present(getChildren(ctx, parentId).find(c => c.block.content === name)).block.id
}

describe('the load pass sweeps only plain rows into Template', () => {
  const WITH_LOOSE = SOURCE.replace(
    '***** Summary\n',
    `***** Summary
**** Reading list
:PROPERTIES:
:ID: cc000000-0000-4000-a000-0000000000aa
:CREATED: ${STAMP}
:KIND: search
:QUERY: {"filter":null}
:END:
**** A loose line
`,
  )

  it('leaves a search node on the tag page', () => {
    const [onTag, inTemplate] = withCtx((ctx) => {
      loadWorkspace(ctx.db, WITH_LOOSE)
      const book = childIdByName(ctx, TAGS, 'book')
      return [childNames(ctx, book), childNames(ctx, TEMPLATE)] as const
    })
    expect(onTag).toEqual(['Fields', 'Template', 'Reading list'])
    expect(inTemplate).toEqual(['Summary', 'A loose line'])
  })

  it('puts a swept row after the existing template content', () => {
    const keys = withCtx((ctx) => {
      loadWorkspace(ctx.db, WITH_LOOSE)
      return ctx.db.prepare('SELECT position FROM placements WHERE parent_id = ?').pluck().all(TEMPLATE) as string[]
    })
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('is byte-stable across a flush-reload-flush cycle', () => {
    const [once, twice] = withCtx((ctx) => {
      loadWorkspace(ctx.db, WITH_LOOSE)
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      return [first, serializeWorkspace(ctx.db)] as const
    })
    expect(twice).toBe(once)
  })
})

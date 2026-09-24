// What a tag's Fields picker offers, and what picking binds.
//
// docs/plans/fields-property-picker.md. The ranking answers "which
// property is this?": what the tag's blocks already use first, then the
// rest, then what the tag already binds (listed greyed, P4).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import {
  bindTypedFieldRow,
  createBlock,
  getPropertyDefinitions,
  searchFieldCandidates,
  unbindTypedFieldRow,
} from '../services/blocks.js'
import { trashBlock } from '../services/trash.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const FIELDS = 'cc000000-0000-4000-a000-000000000001'
const AUTHOR = 'a1000000-0000-4000-a000-000000000001'
const CUISINE = 'a1000000-0000-4000-a000-000000000002'
const CURRENCY = 'a1000000-0000-4000-a000-000000000003'
const CUTS = 'a1000000-0000-4000-a000-000000000004'
const STAMP = '[2026-09-24 Thu 09:00]'

/**
 * `recipe` binds `author`. Two #recipe blocks hold a `cuisine` value, one a
 * `cuts` value; `currency` is used by nothing.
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
*** Pasta  :recipe:
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000000000001
:CREATED: ${STAMP}
:cuisine: italian
:END:
*** Curry  :recipe:
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000000000002
:CREATED: ${STAMP}
:cuisine: thai
:cuts: 3
:END:
*** Invoice
:PROPERTIES:
:ID: aa000000-0000-4000-a000-000000000003
:CREATED: ${STAMP}
:cuts: 9
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
:CREATED: ${STAMP}
:END:
*** recipe
**** Fields
:PROPERTIES:
:ID: ${FIELDS}
:CREATED: ${STAMP}
:KIND: fields
:END:
***** [[ref:${AUTHOR}][author]]
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** author
:PROPERTIES:
:ID: ${AUTHOR}
:CREATED: ${STAMP}
:END:
*** cuisine
:PROPERTIES:
:ID: ${CUISINE}
:CREATED: ${STAMP}
:END:
*** currency
:PROPERTIES:
:ID: ${CURRENCY}
:CREATED: ${STAMP}
:END:
*** cuts
:PROPERTIES:
:ID: ${CUTS}
:CREATED: ${STAMP}
:TYPE: number
:END:
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-fieldcandidates-'))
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

function listed(ctx: Ctx, query: string) {
  return searchFieldCandidates(ctx, 'recipe', query).candidates.map(c => [c.definition.name, c.usageCount, c.bound])
}

describe('searchFieldCandidates', () => {
  it('on an empty query, ranks by use on the tag’s blocks, and lists the bound last', () => {
    // `cuts` counts only the #recipe block holding it, not the Invoice.
    expect(withCtx(ctx => listed(ctx, ''))).toEqual([
      ['cuisine', 2, false],
      ['cuts', 1, false],
      ['currency', 0, false],
      ['author', 0, true],
    ])
  })

  it('filters by the query, a used property still first', () => {
    expect(withCtx(ctx => listed(ctx, 'cu'))).toEqual([
      ['cuisine', 2, false],
      ['cuts', 1, false],
      ['currency', 0, false],
    ])
  })

  it('reports an exact match over every definition', () => {
    withCtx((ctx) => {
      expect(searchFieldCandidates(ctx, 'recipe', 'Cuts').exactMatch).toBe(true)
      expect(searchFieldCandidates(ctx, 'recipe', 'cut').exactMatch).toBe(false)
      expect(searchFieldCandidates(ctx, 'recipe', '').exactMatch).toBe(false)
    })
  })

  it('never lists a trashed definition', () => {
    const names = withCtx((ctx) => {
      trashBlock(ctx, CURRENCY)
      return listed(ctx, 'cu').map(r => r[0])
    })
    expect(names).toEqual(['cuisine', 'cuts'])
  })
})

describe('bindTypedFieldRow with a picked definition', () => {
  it('binds it by id from an empty row, minting nothing, and undoes', () => {
    withCtx((ctx) => {
      const before = getPropertyDefinitions(ctx).length
      const row = createBlock(ctx, '', null, FIELDS, 'b0')
      const bound = bindTypedFieldRow(ctx, row.block.id, CUISINE)!
      expect(bound.defId).toBe(CUISINE)
      expect(bound.defWasCreated).toBe(false)
      expect(getPropertyDefinitions(ctx).length).toBe(before)
      const bindings = () => ctx.db.prepare('SELECT property_id FROM tag_properties WHERE tag = ? ORDER BY position').pluck().all('recipe')
      expect(bindings()).toEqual([AUTHOR, CUISINE])

      unbindTypedFieldRow(ctx, bound)
      expect(bindings()).toEqual([AUTHOR])
      // Redo, as history replays it for a picked bind: the same id again.
      expect(bindTypedFieldRow(ctx, row.block.id, CUISINE)?.defId).toBe(CUISINE)
    })
  })

  it('ignores the row’s text when a definition is picked', () => {
    const defId = withCtx((ctx) => {
      const row = createBlock(ctx, 'cui', null, FIELDS, 'b0')
      return bindTypedFieldRow(ctx, row.block.id, CUISINE)?.defId
    })
    expect(defId).toBe(CUISINE)
  })
})

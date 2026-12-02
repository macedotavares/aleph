// Every direct child of the Properties anchor is a property definition, and
// the org file holds each one.
//
// A row added with + under Properties used to get a block and a placement
// and no `property_definitions` row. It looked like a property, opened into
// nothing, appeared in no picker, and was never written: the serializer
// built the anchor from definitions alone. Reproduced live on 2026-09-24
// (docs/plans/tag-property-creation.md, S1).
//
// Each case reloads into a FRESH database, because the claim under test is
// CLAUDE.md's: the index is rebuildable from the file.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateKeyBetween } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import {
  addTag,
  createBlock,
  getPropertyDefinitions,
  updateBlock,
  updatePropertyDefinition,
} from '../services/blocks.js'
import { createPlacement, movePlacement, removePlacement } from '../services/placements.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const PROPERTIES = '00000000-0000-0000-0000-000000000005'
const AUTHOR = 'a1000000-0000-4000-a000-000000000001'
const FIELDS = 'cc000000-0000-4000-a000-000000000001'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const STAMP = '[2026-09-24 Thu 09:00]'

const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: ${STAMP}
:END:
** Home
:PROPERTIES:
:ID: ${HOME}
:CREATED: ${STAMP}
:END:
*** A note
:PROPERTIES:
:ID: ${NOTE}
:CREATED: ${STAMP}
:END:
** Library
:PROPERTIES:
:ID: ${LIBRARY}
:CREATED: ${STAMP}
:END:
** Tags
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000004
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
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-propanchor-'))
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

/** Load `text` into a brand-new database and hand back its definitions. */
function reload(text: string) {
  return withCtx((ctx) => {
    loadWorkspace(ctx.db, text)
    return getPropertyDefinitions(ctx).map(d => ({ name: d.name, type: d.type }))
  })
}

function lastKey(ctx: Ctx, parentId: string): string | null {
  return ctx.db
    .prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?')
    .pluck()
    .get(parentId) as string | null
}

/** What the + row under Properties does: an empty block after the last. */
function addRow(ctx: Ctx, content = '') {
  return createBlock(ctx, content, null, PROPERTIES, generateKeyBetween(lastKey(ctx, PROPERTIES), null))
}

function placementOf(ctx: Ctx, blockId: string, parentId: string): string {
  return (
    ctx.db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').get(blockId, parentId) as {
      id: string
    }
  ).id
}

describe('a row added under Properties', () => {
  it('is a definition the moment it exists', () => {
    const ids = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx)
      return { row: row.block.id, defs: getPropertyDefinitions(ctx).map(d => d.id) }
    })
    expect(ids.defs).toContain(ids.row)
  })

  it('survives the org file once named, with the settings the user gave it', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx)
      updateBlock(ctx, row.block.id, 'servings', null)
      updatePropertyDefinition(ctx, row.block.id, { type: 'number', multi: false })
      return serializeWorkspace(ctx.db)
    })
    expect(reload(text)).toEqual([
      { name: 'author', type: 'free' },
      { name: 'servings', type: 'number' },
    ])
  })

  it('is not written while it has no name', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      addRow(ctx)
      return serializeWorkspace(ctx.db)
    })
    expect(reload(text).map(d => d.name)).toEqual(['author'])
  })

  it('is kept while nameless if a tag binds it', () => {
    // ACME.org's `album` binds a nameless definition, left over from the
    // schema loss. Dropping it for having no name left the binding
    // pointing at nothing.
    const [once, twice] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      updateBlock(ctx, AUTHOR, '', null)
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      return [first, serializeWorkspace(ctx.db)] as const
    })
    expect(once).toContain(`:ID: ${AUTHOR}`)
    expect(twice).toBe(once)
  })

  it('refuses a name another property already has', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      expect(() => addRow(ctx, 'author')).toThrow(/already exists/)
      // Nothing half-written: no block, no placement.
      const count = ctx.db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(PROPERTIES)
      expect(count).toBe(1)
      const row = addRow(ctx)
      expect(() => updateBlock(ctx, row.block.id, 'author', null)).toThrow(/already exists/)
    })
  })
})

describe('the Properties outline is the order of the file', () => {
  it('keeps a reorder across a reload', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const a = addRow(ctx, 'alpha')
      addRow(ctx, 'beta')
      // Drag `alpha` above `author`.
      const first = ctx.db
        .prepare('SELECT MIN(position) FROM placements WHERE parent_id = ?')
        .pluck()
        .get(PROPERTIES) as string
      movePlacement(ctx, a.placement.id, PROPERTIES, generateKeyBetween(null, first))
      return serializeWorkspace(ctx.db)
    })
    const names = withCtx((ctx) => {
      loadWorkspace(ctx.db, text)
      return (
        ctx.db
          .prepare(
            'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
              'WHERE p.parent_id = ? ORDER BY p.position',
          )
          .pluck()
          .all(PROPERTIES) as string[]
      )
    })
    expect(names).toEqual(['alpha', 'author', 'beta'])
  })

  it('gives each new definition its own position', () => {
    const keys = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      // `addTag` is not involved; `bindTypedFieldRow` and the rest mint
      // through findOrCreatePropertyDefinition, which used to hand every
      // new definition the same key.
      addRow(ctx, 'one')
      addRow(ctx, 'two')
      return ctx.db.prepare('SELECT position FROM placements WHERE parent_id = ?').pluck().all(PROPERTIES)
    })
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('deleting a definition', () => {
  it('stays deleted across a reload', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx, 'doomed')
      trashBlock(ctx, row.block.id)
      return serializeWorkspace(ctx.db)
    })
    expect(reload(text).map(d => d.name)).toEqual(['author'])
  })

  it('stays deleted when it came from the file', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      trashBlock(ctx, AUTHOR)
      return serializeWorkspace(ctx.db)
    })
    expect(reload(text)).toEqual([])
  })

  it('comes back when restored', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx, 'phoenix')
      trashBlock(ctx, row.block.id)
      restoreBlock(ctx, row.block.id)
      return serializeWorkspace(ctx.db)
    })
    expect(reload(text).map(d => d.name)).toEqual(['author', 'phoenix'])
  })
})

describe('moving blocks in and out of Properties', () => {
  it('a plain block moved in becomes a definition, and undo makes it plain again', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const pid = placementOf(ctx, NOTE, HOME)
      const homeKey = ctx.db.prepare('SELECT position FROM placements WHERE id = ?').pluck().get(pid) as string
      movePlacement(ctx, pid, PROPERTIES, generateKeyBetween(lastKey(ctx, PROPERTIES), null))
      expect(getPropertyDefinitions(ctx).map(d => d.id)).toContain(NOTE)
      // Moving it back out by hand is refused, like any property…
      expect(() => movePlacement(ctx, pid, HOME, homeKey)).toThrow(/keeps its place/)
      // …but the undo of the move that promoted it is allowed.
      movePlacement(ctx, pid, HOME, homeKey, true)
      expect(getPropertyDefinitions(ctx).map(d => d.id)).not.toContain(NOTE)
    })
  })

  it('refuses to move out even an unused definition on its defaults', () => {
    // Tab under the property above is the usual way this happens, and it
    // is almost always an accident. Decided 2026-09-24.
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx, 'spare')
      expect(() => movePlacement(ctx, row.placement.id, AUTHOR, 'a0')).toThrow(/keeps its place/)
      expect(getPropertyDefinitions(ctx).map(d => d.id)).toContain(row.block.id)
    })
  })

  it('refuses to move in a block a definition could not hold', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      addTag(ctx, NOTE, 'book')
      // Tagged, it is filed in the Library too: two places.
      expect(() => movePlacement(ctx, placementOf(ctx, NOTE, HOME), PROPERTIES, 'zz')).toThrow(/more than one place/)
      // Down to its Library entry, it is refused for the tag.
      removePlacement(ctx, placementOf(ctx, NOTE, HOME))
      const pid = placementOf(ctx, NOTE, LIBRARY)
      expect(() => movePlacement(ctx, pid, PROPERTIES, 'zz')).toThrow(/tagged/)
      expect(getPropertyDefinitions(ctx).map(d => d.id)).not.toContain(NOTE)
    })
  })

  it('refuses to move out a definition a tag binds, and changes nothing', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const pid = placementOf(ctx, AUTHOR, PROPERTIES)
      expect(() => movePlacement(ctx, pid, HOME, 'zz')).toThrow(/keeps its place/)
      expect(getPropertyDefinitions(ctx).map(d => d.id)).toContain(AUTHOR)
      const parent = ctx.db.prepare('SELECT parent_id FROM placements WHERE id = ?').pluck().get(pid)
      expect(parent).toBe(PROPERTIES)
    })
  })

  it('refuses to move out a definition the user has configured', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx, 'rating')
      updatePropertyDefinition(ctx, row.block.id, { type: 'number' })
      expect(() => movePlacement(ctx, row.placement.id, HOME, 'zz')).toThrow(/keeps its place/)
    })
  })

  it('refuses a reference to a block that is not a definition', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      expect(() => createPlacement(ctx, NOTE, PROPERTIES, 'zz', { isReference: true })).toThrow(/Only a property/)
    })
  })
})

describe('a definition whose Properties row was removed', () => {
  it('is written once, and its other placements stay links', () => {
    const text = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      // `author` is also bound in book's Fields, so deleting its row removes
      // the placement and keeps the block (recordDeletePlacementOrTrash).
      removePlacement(ctx, placementOf(ctx, AUTHOR, PROPERTIES))
      return serializeWorkspace(ctx.db)
    })
    expect(text.split(`:ID: ${AUTHOR}`).length - 1).toBe(1)
    expect(text).toContain(`[[ref:${AUTHOR}][author]]`)
    expect(reload(text)).toEqual([{ name: 'author', type: 'free' }])
  })

  it('can have its row put back, which is the undo of removing it', () => {
    withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const pid = placementOf(ctx, AUTHOR, PROPERTIES)
      const key = ctx.db.prepare('SELECT position FROM placements WHERE id = ?').pluck().get(pid) as string
      removePlacement(ctx, pid)
      expect(() => createPlacement(ctx, AUTHOR, PROPERTIES, key)).not.toThrow()
      expect(() => createPlacement(ctx, AUTHOR, PROPERTIES, 'zz')).toThrow(/already in Properties/)
    })
  })
})

describe('the file is stable', () => {
  it('is byte-stable across a flush-reload-flush cycle after edits', () => {
    const [once, twice] = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = addRow(ctx)
      updateBlock(ctx, row.block.id, 'servings', null)
      const first = serializeWorkspace(ctx.db)
      loadWorkspace(ctx.db, first)
      return [first, serializeWorkspace(ctx.db)] as const
    })
    expect(twice).toBe(once)
  })
})

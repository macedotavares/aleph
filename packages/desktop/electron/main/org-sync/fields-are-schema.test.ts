// An outline operation on a tag's `Fields` container IS a schema operation.
//
// The container's child placements are what the org file carries, so moving,
// deleting or typing a row has to move `tag_properties` with it. Before this,
// the two could disagree until a relaunch silently corrected the index — and
// "silently corrected" is how every tag lost its bindings twice.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { bindTypedFieldRow, createBlock, getTagContainer, unbindTypedFieldRow } from '../services/blocks.js'
import { getChildren, movePlacement, removePlacement } from '../services/placements.js'
import { trashBlock } from '../services/trash.js'
import type { Ctx } from '../services/context.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const AUTHOR = 'a1000000-0000-4000-a000-000000000001'
const RATING = 'a1000000-0000-4000-a000-000000000005'
const FIELDS = 'cc000000-0000-4000-a000-000000000001'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const STAMP = '[2026-09-23 Wed 09:00]'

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
:REQUIRED: ${RATING}
:END:
***** [[ref:${AUTHOR}][author]]
***** [[ref:${RATING}][Rating]]
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: ${STAMP}
:END:
*** author
:PROPERTIES:
:ID: ${AUTHOR}
:CREATED: ${STAMP}
:TYPE: text
:MULTI: false
:END:
*** Rating
:PROPERTIES:
:ID: ${RATING}
:CREATED: [2026-09-23 Wed 09:01]
:TYPE: number
:MULTI: false
:END:
`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-fieldsops-'))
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

function bindings(ctx: Ctx): string[] {
  return (
    ctx.db
      .prepare('SELECT property_id FROM tag_properties WHERE tag = ? ORDER BY position ASC')
      .all('book') as Array<{ property_id: string }>
  ).map(r => r.property_id)
}

function placementOf(ctx: Ctx, blockId: string, parentId: string): string {
  return (
    ctx.db
      .prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?')
      .get(blockId, parentId) as { id: string }
  ).id
}

describe('editing the Fields outline edits the schema', () => {
  it('deleting the row unbinds the property', () => {
    const after = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      removePlacement(ctx, placementOf(ctx, AUTHOR, FIELDS))
      return bindings(ctx)
    })
    expect(after).toEqual([RATING])
  })

  it('dragging a row out of Fields unbinds it', () => {
    const after = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      movePlacement(ctx, placementOf(ctx, AUTHOR, FIELDS), HOME, 'a0')
      return bindings(ctx)
    })
    expect(after).toEqual([RATING])
  })

  it('reordering rows reorders the schema', () => {
    const after = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      // Move `Rating` above `author`.
      movePlacement(ctx, placementOf(ctx, RATING, FIELDS), FIELDS, 'a')
      return bindings(ctx)
    })
    expect(after).toEqual([RATING, AUTHOR])
  })

  it('trashing a definition unbinds it from every tag', () => {
    const after = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      trashBlock(ctx, AUTHOR)
      return bindings(ctx)
    })
    expect(after).toEqual([RATING])
  })

  it('keeps `required` across a reorder', () => {
    // It is per-(tag, property) and lives on the container's drawer, so a
    // rewrite of the bindings must carry it by id rather than by position.
    const required = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      movePlacement(ctx, placementOf(ctx, RATING, FIELDS), FIELDS, 'a')
      return (
        ctx.db
          .prepare('SELECT property_id FROM tag_properties WHERE tag = ? AND required = 1')
          .all('book') as Array<{ property_id: string }>
      ).map(r => r.property_id)
    })
    expect(required).toEqual([RATING])
  })
})

describe('typing a row in Fields creates the field', () => {
  it('resolves a new name to a new definition, bound to the tag', () => {
    const { bound, defName, orgOut } = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = createBlock(ctx, 'publisher', null, FIELDS, 'z0')
      const defId = bindTypedFieldRow(ctx, row.block.id)!.defId
      return {
        bound: bindings(ctx),
        defName: (
          ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').get(defId) as {
            content: string
          }
        ).content,
        orgOut: serializeWorkspace(ctx.db),
      }
    })
    expect(defName).toBe('publisher')
    expect(bound).toHaveLength(3)
    // The definition is a real one under the Properties anchor, and the
    // binding is a reference to it — the same shape dragging one in gives.
    expect(orgOut).toContain('*** publisher')
    expect(orgOut).toContain('][publisher]]')
  })

  it('resolves an existing name to the existing definition', () => {
    // Typing `Rating` under another tag must bind THE `Rating`, never mint a
    // second definition with the same name.
    const { defs, bound } = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      removePlacement(ctx, placementOf(ctx, RATING, FIELDS))
      const row = createBlock(ctx, 'Rating', null, FIELDS, 'z0')
      const defId = bindTypedFieldRow(ctx, row.block.id)?.defId ?? null
      return {
        defs: (
          ctx.db
            .prepare(
              'SELECT COUNT(*) AS n FROM property_definitions pd JOIN blocks b ON b.id = pd.id ' +
                "WHERE b.content = 'Rating'",
            )
            .get() as { n: number }
        ).n,
        bound: defId,
      }
    })
    expect(defs).toBe(1)
    expect(bound).toBe(RATING)
  })

  it('leaves an empty row alone', () => {
    // A fresh bullet is not a field until it has a name.
    const result = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = createBlock(ctx, '', null, FIELDS, 'z0')
      return bindTypedFieldRow(ctx, row.block.id)
    })
    expect(result).toBeNull()
  })

  it('survives the org file', () => {
    const bound = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = createBlock(ctx, 'publisher', null, FIELDS, 'z0')
      bindTypedFieldRow(ctx, row.block.id)
      loadWorkspace(ctx.db, serializeWorkspace(ctx.db))
      return (
        ctx.db
          .prepare(
            'SELECT b.content AS name FROM tag_properties tp JOIN blocks b ON b.id = tp.property_id ' +
              "WHERE tp.tag = 'book' ORDER BY tp.position ASC",
          )
          .all() as Array<{ name: string }>
      ).map(r => r.name)
    })
    expect(bound).toEqual(['author', 'Rating', 'publisher'])
  })

  it('is undone exactly by unbindTypedFieldRow', () => {
    // Decision #11. The receipt is what makes this reversible: it names the
    // placement that was replaced, by the id it had, so a redo→undo cycle
    // does not drift the way a `removePlacement` command would.
    const { rowsAfter, defsAfter, trashed } = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = createBlock(ctx, 'publisher', null, FIELDS, 'z0')
      const bound = bindTypedFieldRow(ctx, row.block.id)!
      unbindTypedFieldRow(ctx, bound)
      const fieldsId = getTagContainer(ctx, (
        ctx.db.prepare("SELECT id FROM blocks WHERE content = 'book'").get() as { id: string }
      ).id, 'fields')!
      return {
        rowsAfter: getChildren(ctx, fieldsId).map(c => c.block.content),
        // The definition this bind minted goes with it.
        defsAfter: (
          ctx.db
            .prepare(
              'SELECT COUNT(*) AS n FROM property_definitions pd JOIN blocks b ON b.id = pd.id ' +
                "WHERE b.content = 'publisher' AND pd.id NOT IN (SELECT block_id FROM trash)",
            )
            .get() as { n: number }
        ).n,
        trashed: (
          ctx.db.prepare('SELECT COUNT(*) AS n FROM trash WHERE block_id = ?').get(row.block.id) as {
            n: number
          }
        ).n,
      }
    })
    // The typed row is back, as plain text, where it was.
    expect(rowsAfter).toEqual(['author', 'Rating', 'publisher'])
    expect(defsAfter).toBe(0)
    expect(trashed).toBe(0)
  })

  it('leaves a definition it did not create', () => {
    // Binding `Rating` under another tag finds the existing definition. Undo
    // must not trash it — it is someone else's.
    const survives = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      removePlacement(ctx, placementOf(ctx, RATING, FIELDS))
      const row = createBlock(ctx, 'Rating', null, FIELDS, 'z0')
      const bound = bindTypedFieldRow(ctx, row.block.id)!
      expect(bound.defWasCreated).toBe(false)
      unbindTypedFieldRow(ctx, bound)
      return (
        ctx.db.prepare('SELECT COUNT(*) AS n FROM trash WHERE block_id = ?').get(RATING) as {
          n: number
        }
      ).n
    })
    expect(survives).toBe(0)
  })

  it('does not leave the typed placeholder behind', () => {
    const rows = withCtx((ctx) => {
      loadWorkspace(ctx.db, SOURCE)
      const row = createBlock(ctx, 'publisher', null, FIELDS, 'z0')
      bindTypedFieldRow(ctx, row.block.id)
      return getChildren(ctx, getTagContainer(ctx, (
        ctx.db.prepare("SELECT id FROM blocks WHERE content = 'book'").get() as { id: string }
      ).id, 'fields')!).map(c => c.block.content)
    })
    expect(rows).toEqual(['author', 'Rating', 'publisher'])
  })
})

// The formula of a property set by one (FX4, docs/plans/fx4-formulas-in-fields.md
// 2.3 and 2.5): made once under its definition, written to the file as a
// formula heading under the definition's with `:SET_BY: formula` in its
// drawer, the same after a load, a save and a load again, its links' labels
// following a rename, and taken away and made again by undo and redo.

import { describe, expect, it } from 'vitest'
import { formatOrgLink, FORMULA_KIND, present } from '@aleph/shared'
import { withIndex } from '../../../test-support/with-index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { addPropertyValue } from './block-properties.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { createFieldFormula, firstFormulaChild } from './field-formula.js'
import { applyOutlineEdit } from './outline-edit.js'
import { getPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { setBlockKind } from './search.js'
import { fieldRowId } from './tag-fields.js'
import { beginTaking, bringBack, takeAwayMade } from './take-away.js'

const PRICE = '01a1f600-0000-7a00-a000-0000000000f1'
const QTY = '01a1f600-0000-7a00-a000-0000000000f2'
const TOTAL = '01a1f600-0000-7a00-a000-0000000000f3'

const definition = (id: string, name: string, children = '') => `*** ${name}
:PROPERTIES:
:ID: ${id}
:CREATED: [2026-11-24 Tue 10:00]
:TYPE: number
:MULTI: false
:END:
${children}`

/** Price, Qty and Total, all Number; Total has a row of its own under it already. */
const SOURCE = `* Root
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000001
:CREATED: [2026-11-24 Tue 10:00]
:END:
** Library
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000002
:CREATED: [2026-11-24 Tue 10:00]
:END:
** Properties
:PROPERTIES:
:ID: 00000000-0000-0000-0000-000000000005
:CREATED: [2026-11-24 Tue 10:00]
:END:
${definition(PRICE, 'Price')}${definition(QTY, 'Qty')}${definition(TOTAL, 'Total', '**** a note on the total\n')}`

/** The formula Total works out, as the file stores it. */
const FORMULA = `=[@${formatOrgLink(PRICE, 'Price')}]*[@${formatOrgLink(QTY, 'Qty')}]`

/** Set by · Formula as the window's step makes it: the setting, then the row, then its text. */
function chooseFormula(ctx: Ctx): string {
  updatePropertyDefinition(ctx, TOTAL, { setBy: 'formula' })
  const made = present(createFieldFormula(ctx, TOTAL))
  updateBlock(ctx, made.block.id, FORMULA, null)
  return made.block.id
}

const contentOf = (ctx: Ctx, id: string) =>
  (ctx.db.prepare('SELECT content, kind FROM blocks WHERE id = ?').get(id) as { content: string; kind: string | null } | undefined) ?? null

describe('createFieldFormula (FX4)', () => {
  it('writes `=` as a formula row, last under the definition', () => {
    withIndex(SOURCE, (ctx) => {
      const made = present(createFieldFormula(ctx, TOTAL))
      expect(made).toMatchObject({ block: { content: '=', kind: FORMULA_KIND }, placement: { parentId: TOTAL } })
      const children = ctx.db
        .prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position')
        .pluck()
        .all(TOTAL)
      expect(children).toEqual(['a note on the total', '='])
      expect(firstFormulaChild(ctx.db, TOTAL)).toBe(made.block.id)
      expect(firstFormulaChild(ctx.db, PRICE)).toBeNull()
    })
  })

  it('makes it once: again gives null, and the first formula child is the one', () => {
    withIndex(SOURCE, (ctx) => {
      const first = present(createFieldFormula(ctx, TOTAL)).block.id
      expect(createFieldFormula(ctx, TOTAL)).toBeNull()
      expect(firstFormulaChild(ctx.db, TOTAL)).toBe(first)
    })
  })

  it('writes `:SET_BY: formula` and the formula heading under the definition, and a load, a save and a load again agree', () => {
    withIndex(SOURCE, (ctx) => {
      const id = chooseFormula(ctx)
      const text = serializeWorkspace(ctx.db)
      expect(text).toContain(`:ID: ${TOTAL}\n`)
      expect(text).toMatch(new RegExp(`:ID: ${TOTAL}\\n(?::(?:CREATED|UPDATED): [^\\n]+\\n)*:TYPE: number\\n:MULTI: false\\n:SET_BY: formula\\n:END:`))
      const heading = text.slice(text.indexOf(`:ID: ${TOTAL}\n`))
      expect(heading).toMatch(new RegExp(`\\n\\*{4} ${FORMULA.replace(/[[\]*@]/gu, '\\$&')}\\n:PROPERTIES:\\n:ID: ${id}\\n(?:[^\\n]+\\n)*?:KIND: formula\\n`))
      loadWorkspace(ctx.db, text)
      expect(getPropertyDefinition(ctx, TOTAL)).toMatchObject({ setBy: 'formula', multi: false })
      expect(firstFormulaChild(ctx.db, TOTAL)).toBe(id)
      expect(contentOf(ctx, id)).toEqual({ content: FORMULA, kind: FORMULA_KIND })
      expect(serializeWorkspace(ctx.db)).toBe(text)
    })
  })

  it('keeps the row through Set by back to You and to Formula again', () => {
    withIndex(SOURCE, (ctx) => {
      const id = chooseFormula(ctx)
      updatePropertyDefinition(ctx, TOTAL, { setBy: null })
      expect(firstFormulaChild(ctx.db, TOTAL)).toBe(id)
      updatePropertyDefinition(ctx, TOTAL, { setBy: 'formula' })
      expect(createFieldFormula(ctx, TOTAL)).toBeNull()
      expect(contentOf(ctx, id)?.content).toBe(FORMULA)
    })
  })

  it('stays the property’s formula whatever its text: Backspace’s write on its `=` is refused whole, and an emptied one keeps its kind (backlog #1555)', () => {
    withIndex(SOURCE, (ctx) => {
      updatePropertyDefinition(ctx, TOTAL, { setBy: 'formula' })
      const id = present(createFieldFormula(ctx, TOTAL)).block.id
      // The write Backspace on a formula's lone `=` makes of an ordinary row: its text gone and its kind with it.
      const unmake = () =>
        applyOutlineEdit(ctx, { ops: [{ kind: 'text', blockId: id, content: '', before: '=', at: 7, rowKind: { before: FORMULA_KIND, after: null } }] })
      expect(unmake).toThrow(/keeps its kind/u)
      expect(contentOf(ctx, id)).toEqual({ content: '=', kind: FORMULA_KIND })
      expect(() => {
        setBlockKind(ctx, id, null)
      }).toThrow(/keeps its kind/u)
      // Its text emptied, or made words: still the formula Set by names.
      for (const text of ['', 'words']) {
        updateBlock(ctx, id, text, null)
        expect(contentOf(ctx, id)).toEqual({ content: text, kind: FORMULA_KIND })
        expect(firstFormulaChild(ctx.db, TOTAL)).toBe(id)
      }
      expect(getPropertyDefinition(ctx, TOTAL).setBy).toBe('formula')
      // A formula row elsewhere is unmade as ever, and so is a second one under the definition.
      const other = createBlock(ctx, '=', null, TOTAL, 'zz').block.id
      setBlockKind(ctx, other, FORMULA_KIND)
      setBlockKind(ctx, other, null)
      expect(contentOf(ctx, other)?.kind).toBeNull()
    })
  })

  it('takes a rename of Price into the formula’s label, the link’s id kept', () => {
    withIndex(SOURCE, (ctx) => {
      const id = chooseFormula(ctx)
      updateBlock(ctx, PRICE, 'Unit price', null)
      expect(contentOf(ctx, id)?.content).toBe(`=[@${formatOrgLink(PRICE, 'Unit price')}]*[@${formatOrgLink(QTY, 'Qty')}]`)
    })
  })

  it('is taken away by undo with the setting, and made again by redo with its kind and text', () => {
    withIndex(SOURCE, (ctx) => {
      const before = getPropertyDefinition(ctx, TOTAL)
      const id = chooseFormula(ctx)
      // Undo, as the step's commands replay backwards: the row, then the setting.
      beginTaking(ctx.db)
      expect(takeAwayMade(ctx, id)).toBe('taken')
      updatePropertyDefinition(ctx, TOTAL, { setBy: before.setBy, multi: before.multi })
      expect(contentOf(ctx, id)).toBeNull()
      expect(firstFormulaChild(ctx.db, TOTAL)).toBeNull()
      expect(getPropertyDefinition(ctx, TOTAL)).toMatchObject({ setBy: null, multi: false })
      // Redo: the setting, then the row made again.
      updatePropertyDefinition(ctx, TOTAL, { setBy: 'formula' })
      bringBack(ctx, id)
      expect(contentOf(ctx, id)).toEqual({ content: FORMULA, kind: FORMULA_KIND })
      expect(firstFormulaChild(ctx.db, TOTAL)).toBe(id)
      expect(getPropertyDefinition(ctx, TOTAL).setBy).toBe('formula')
    })
  })
})

describe('a formula value (FX4 2.7)', () => {
  const ROOT = '00000000-0000-0000-0000-000000000001'
  /** Every block's text and kind, by id. */
  const blocksOf = (ctx: Ctx) => ctx.db.prepare('SELECT id, content, kind FROM blocks ORDER BY id').all()

  it('keeps its kind through a save and a load: the index after is the index before', () => {
    withIndex(SOURCE, (ctx) => {
      const node = createBlock(ctx, 'An invoice', null, ROOT, 'a0').block.id
      addPropertyValue(ctx, { id: fieldRowId(node, PRICE), blockId: node, propertyId: PRICE }, '7', null)
      addPropertyValue(ctx, { id: fieldRowId(node, QTY), blockId: node, propertyId: QTY }, '2', null)
      const value = ctx.db
        .prepare(
          'SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id = ? AND bp.property_id = ?',
        )
        .pluck()
        .get(node, QTY) as string
      setBlockKind(ctx, value, FORMULA_KIND)
      updateBlock(ctx, value, '=2*3', null)
      const before = blocksOf(ctx)
      const text = serializeWorkspace(ctx.db)
      // The value's node, written in full under its property, says what it is.
      expect(text).toMatch(new RegExp(`:ID: ${value}\\n(?:[^\\n]+\\n)*?:KIND: formula\\n`))
      loadWorkspace(ctx.db, text)
      expect(contentOf(ctx, value)).toEqual({ content: '=2*3', kind: FORMULA_KIND })
      expect(blocksOf(ctx)).toEqual(before)
      // The node is written again as it was.
      const written = (all: string) => all.slice(all.indexOf('** An invoice\n'), all.indexOf('** Tags\n')).replace(/\*\* Calendar\n[^*]+/u, '')
      expect(written(text)).toContain(`:ID: ${value}\n`)
      expect(written(serializeWorkspace(ctx.db))).toBe(written(text))
    })
  })
})

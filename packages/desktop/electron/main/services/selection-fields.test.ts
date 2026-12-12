// The rows' toolbar over a selection (backlog #112, docs/plans/rows-toolbar.md,
// parts 2 and 3): the tags and the properties the selected blocks hold, a
// property set on every one that has it (your answers of 2026-12-12: any
// property one of them has, "Mixed" where they differ, a block without it
// skipped), its undo, and a tag put on many blocks in one call.

import { describe, expect, it } from 'vitest'
import { present, type SetFieldReceipt } from '@aleph/shared'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { withIndex } from '../../../test-support/with-index.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue, getBlockProperties } from './block-properties.js'
import { createPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { positionAfterLast } from './positions.js'
import { selectionFacts, setFieldOnBlocks, setFieldOnBlocksSteps, undoSetFieldOnBlocks, undoSetFieldOnBlocksSteps } from './selection-fields.js'
import { addTag, addTagToBlocks, addTagToBlocksSteps } from './tag-edits.js'
import { addTagProperty } from './tag-schema.js'
import { fieldRowId } from './tag-fields.js'
import { runSteps } from './write-line.js'
import type { Ctx } from './context.js'

/** Three rows tagged #trip, whose tag gives Due and Mode; a fourth untagged, holding Mode alone. */
function workspace(ctx: Ctx) {
  const row = (text: string) => createBlock(ctx, text, null, HOME, positionAfterLast(ctx.db, HOME)).block.id
  const due = createPropertyDefinition(ctx, 'Due', 'date', false).id
  const mode = createPropertyDefinition(ctx, 'Mode', 'free', false).id
  const rows = ['Ferry', 'Train', 'Coach'].map(row)
  for (const id of rows) addTag(ctx, id, 'trip')
  addTagProperty(ctx, 'trip', due)
  addTagProperty(ctx, 'trip', mode)
  const loose = row('Bicycle')
  const value = (id: string, field: string, text: string) => addPropertyValue(ctx, { id: fieldRowId(id, field), blockId: id, propertyId: field }, text, null)
  value(present(rows[0]), mode, 'sea')
  value(present(rows[1]), mode, 'rail')
  value(loose, mode, 'road')
  return { due, mode, rows, loose, all: [...rows, loose] }
}

/** A block's values of a property, as text: a value that follows its node is stored empty, and its node holds the text. */
function valuesOf(ctx: Ctx, blockId: string, propertyId: string): string[] {
  const content = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  return (getBlockProperties(ctx, blockId).find((p) => p.propertyId === propertyId)?.values ?? []).map((v) =>
    v.value !== '' || v.refBlockId === null ? v.value : (content.get(v.refBlockId) as string),
  )
}

describe("a selection's tags and properties", () => {
  it('lists every tag with its carriers, and every property one block has with what they hold', () => {
    withIndex(SOURCE, (ctx) => {
      const w = workspace(ctx)
      const facts = selectionFacts(ctx, w.all)
      expect(facts.tags).toEqual([{ tag: 'trip', blockIds: w.rows }])
      const due = facts.fields.find((f) => f.propertyId === w.due)
      const mode = facts.fields.find((f) => f.propertyId === w.mode)
      expect(due).toMatchObject({ name: 'Due', type: 'date', blockIds: w.rows, value: { kind: 'empty' } })
      expect(mode).toMatchObject({ name: 'Mode', blockIds: w.all, value: { kind: 'mixed' } })
      // Two rows holding the same value read as that value.
      expect(selectionFacts(ctx, [present(w.rows[0])]).fields.find((f) => f.propertyId === w.mode)?.value).toMatchObject({ kind: 'same', label: 'sea' })
    })
  })

  it('leaves out a property a formula sets', () => {
    withIndex(SOURCE, (ctx) => {
      const w = workspace(ctx)
      updatePropertyDefinition(ctx, w.mode, { setBy: 'formula' })
      expect(selectionFacts(ctx, w.all).fields.map((f) => f.propertyId)).toEqual([w.due])
      expect(() => setFieldOnBlocks(ctx, { propertyId: w.mode, blockIds: w.all, value: 'air', refBlockId: null })).toThrow(/formula/u)
    })
  })
})

describe('a property set on a selection', () => {
  it('replaces every value on the blocks that have it, skips the one without, and its undo puts each back', () => {
    withIndex(SOURCE, (ctx) => {
      const w = workspace(ctx)
      const receipt = setFieldOnBlocks(ctx, { propertyId: w.due, blockIds: w.all, value: '2026-12-20', refBlockId: null })
      expect(receipt.asked).toBe(4)
      expect(receipt.rows.map((r) => r.blockId)).toEqual(w.rows)
      for (const id of w.rows) expect(valuesOf(ctx, id, w.due)).toEqual(['2026-12-20'])
      expect(getBlockProperties(ctx, w.loose).some((p) => p.propertyId === w.due)).toBe(false)

      const mode = setFieldOnBlocks(ctx, { propertyId: w.mode, blockIds: w.all, value: 'air', refBlockId: null })
      expect(mode.rows).toHaveLength(4)
      for (const id of w.all) expect(valuesOf(ctx, id, w.mode)).toEqual(['air'])
      expect(selectionFacts(ctx, w.all).fields.find((f) => f.propertyId === w.mode)?.value).toMatchObject({ kind: 'same', label: 'air' })

      undoSetFieldOnBlocks(ctx, mode)
      expect(w.all.map((id) => valuesOf(ctx, id, w.mode))).toEqual([['sea'], ['rail'], [], ['road']])
      undoSetFieldOnBlocks(ctx, receipt)
      for (const id of w.rows) expect(valuesOf(ctx, id, w.due)).toEqual([])
    })
  })

  it('writes a Date as its picker does, and refuses what is no date', () => {
    withIndex(SOURCE, (ctx) => {
      const w = workspace(ctx)
      const receipt = setFieldOnBlocks(ctx, { propertyId: w.due, blockIds: [present(w.rows[0])], value: '2026-12-20', refBlockId: null })
      const ref = ctx.db.prepare('SELECT ref_block_id FROM block_property_values WHERE id = ?').pluck().get(present(receipt.rows[0]).valueId) as string
      expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(ref)).toBe('<2026-12-20 Sun>')
      expect(() => setFieldOnBlocks(ctx, { propertyId: w.due, blockIds: w.rows, value: 'soon', refBlockId: null })).toThrow(/not a date/u)
    })
  })

  it('in steps leaves what it leaves in one go, and so does its undo', () => {
    const run = (stepped: boolean) =>
      withIndex(SOURCE, (ctx) => {
        const w = workspace(ctx)
        const request = { propertyId: w.mode, blockIds: w.all, value: 'air', refBlockId: null }
        const receipt: SetFieldReceipt = stepped
          ? ctx.db.transaction(() => runSteps(setFieldOnBlocksSteps(ctx, request).steps))()
          : setFieldOnBlocks(ctx, request)
        const after = w.all.map((id) => valuesOf(ctx, id, w.mode))
        if (stepped) {
          ctx.db.transaction(() => {
            runSteps(undoSetFieldOnBlocksSteps(ctx, receipt).steps)
          })()
        } else undoSetFieldOnBlocks(ctx, receipt)
        return { blocks: receipt.rows.map((r) => r.blockId).length, after, back: w.all.map((id) => valuesOf(ctx, id, w.mode)) }
      })
    expect(run(true)).toEqual(run(false))
  })
})

describe('a tag put on a selection in one call', () => {
  it('tags the blocks that lack it, once each, and answers each with its receipt', () => {
    withIndex(SOURCE, (ctx) => {
      const w = workspace(ctx)
      const tagged = addTagToBlocks(ctx, 'trip', [...w.all, w.loose])
      expect(tagged.map((t) => t.blockId)).toEqual([w.loose])
      expect(selectionFacts(ctx, w.all).tags).toEqual([{ tag: 'trip', blockIds: w.all }])
      const steps = addTagToBlocksSteps(ctx, 'boat', w.all)
      expect(steps.total).toBe(4)
      expect(ctx.db.transaction(() => runSteps(steps.steps))()).toHaveLength(4)
    })
  })
})

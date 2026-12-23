// Undo of a rename puts back exactly what its labels did
// (docs/plans/clones-pills-links.md, item 7). Undo used to write the old
// text and relabel backwards, which also took a label that said the new
// name before the rename, and left the other name the new main name took
// dropped. Now the relabel returns what it changed, and undo restores that.

import { describe, expect, it } from 'vitest'
import { FORMULA_KIND, present, type BlockKind } from '@aleph/shared'
import { getBlock } from './block-reads.js'
import { addTag, renameTag } from './tag-edits.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { restoreLabels, settleLabels, takeRelabelReceipt, writtenLabel } from './labels.js'
import { applyOutlineEdit } from './outline-edit.js'
import { setBlockKind } from './search.js'
import { withIndex } from '../../../test-support/with-index.js'

const STAMP = '[2026-10-06 Tue 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const NINA = 'ru000000-0000-4000-a000-000000000001'
const DINNER = 'ru000000-0000-4000-a000-000000000002'
const NICK = 'ru000000-0000-4000-a000-000000000003'
const ME = 'ru000000-0000-4000-a000-000000000004'
const SPOUSE = 'ru000000-0000-4000-a000-000000000005'

/** "nina", also "Nini": mentioned by her name, and by her other name; a field holds her. */
const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}` +
  `*** nina\n${drawer(NINA, ':ALIASES: Nini\n')}` +
  `*** Jantar com [[id:${NINA}][nina]] hoje\n${drawer(DINNER)}` +
  `*** A [[id:${NINA}][Nini]] riu-se\n${drawer(NICK)}` +
  `*** Eu\n${drawer(ME, `:spouse: [[id:${NINA}][nina]]\n`)}` +
  `** Properties\n${drawer('00000000-0000-0000-0000-000000000005')}` +
  `*** spouse\n${drawer(SPOUSE, ':TYPE: free\n')}`

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  return withIndex(SOURCE, fn)
}

const text = (ctx: Ctx, id: string) => getBlock(ctx, id).content
const names = (ctx: Ctx) => ctx.db.prepare('SELECT aliases FROM blocks WHERE id = ?').pluck().get(NINA)
/** The value's label as the file writes it: a label that follows Nina is stored empty (EA15b part 2). */
const valueLabel = (ctx: Ctx) =>
  writtenLabel(ctx.db, ctx.db.prepare('SELECT id FROM block_property_values WHERE ref_block_id = ?').pluck().get(NINA) as string)

/** Undo of a text step, as the history replays it. */
function undo(ctx: Ctx, before: string, receipt: ReturnType<typeof settleLabels>) {
  updateBlock(ctx, NINA, before, null, { labels: 'keep' })
  if (receipt !== null) restoreLabels(ctx, receipt)
}

describe('undo of a rename', () => {
  it('typed to one of her other names: every label and the other name come back', () => {
    withCtx(ctx => {
      const before = { dinner: text(ctx, DINNER), nick: text(ctx, NICK), names: names(ctx), value: valueLabel(ctx) }
      updateBlock(ctx, NINA, 'Nin', null, { labels: 'later' })
      updateBlock(ctx, NINA, 'Nini', null, { labels: 'later' })
      const receipt = settleLabels(ctx, NINA)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${NINA}][Nini]] hoje`)
      expect(names(ctx)).toBeNull()
      undo(ctx, 'nina', receipt)
      expect(text(ctx, NINA)).toBe('nina')
      expect({ dinner: text(ctx, DINNER), nick: text(ctx, NICK), names: names(ctx), value: valueLabel(ctx) }).toEqual(before)
    })
  })

  it('made in one write: its receipt waits for the step that records it', () => {
    withCtx(ctx => {
      updateBlock(ctx, NINA, 'Nina Duarte', null)
      const receipt = takeRelabelReceipt(ctx.db, NINA)
      expect(receipt?.content).toBe('Nina Duarte')
      expect(receipt?.texts.map(t => t.id)).toEqual([DINNER])
      // Taken once.
      expect(takeRelabelReceipt(ctx.db, NINA)).toBeNull()
      undo(ctx, 'nina', receipt)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${NINA}][nina]] hoje`)
      expect(valueLabel(ctx)).toBe('nina')
    })
  })

  it('leaves a text edited since as it is now', () => {
    withCtx(ctx => {
      updateBlock(ctx, NINA, 'Nina Duarte', null)
      const receipt = takeRelabelReceipt(ctx.db, NINA)
      updateBlock(ctx, DINNER, `Jantar com [[id:${NINA}][Nina Duarte]] amanhã`, null)
      undo(ctx, 'nina', receipt)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${NINA}][Nina Duarte]] amanhã`)
    })
  })
})

// A rename edits the renamed node alone (EA13, question 9,
// docs/plans/ea13-devices-in-sync.md): the rows that show its name show the
// new one and keep their edit time, so a rename is one change between devices.
describe('a rename and the rows that show the name', () => {
  const edited = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(id) as number

  it("keeps a mention's row's edit time, and its undo too", () => {
    withCtx(ctx => {
      const before = edited(ctx, DINNER)
      updateBlock(ctx, NINA, 'Nina Duarte', null)
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${NINA}][Nina Duarte]] hoje`)
      expect(edited(ctx, DINNER)).toBe(before)
      expect(edited(ctx, NINA)).toBeGreaterThan(before)
      undo(ctx, 'nina', takeRelabelReceipt(ctx.db, NINA))
      expect(text(ctx, DINNER)).toBe(`Jantar com [[id:${NINA}][nina]] hoje`)
      expect(edited(ctx, DINNER)).toBe(before)
    })
  })

  it("keeps a tag's carriers' edit time", () => {
    withCtx(ctx => {
      addTag(ctx, DINNER, 'plans')
      ctx.db.prepare('UPDATE blocks SET updated_at = 1 WHERE id = ?').run(DINNER)
      renameTag(ctx, 'plans', 'outings')
      expect(ctx.db.prepare('SELECT tag FROM block_tags WHERE block_id = ?').pluck().all(DINNER)).toEqual(['outings'])
      expect(edited(ctx, DINNER)).toBe(1)
    })
  })
})

// A change of a row's kind changes its name as a change of its text does
// (backlog #1730): `Rate =1+2` is named so as a plain row, and `Rate` as a
// formula. The labels follow once, each side's name read under its own kind,
// and the step's undo puts back exactly what they did.
describe('a change of kind and the labels that follow the name', () => {
  const RATE = 'ru000000-0000-4000-a000-000000000011'
  const HOLDER = 'ru000000-0000-4000-a000-000000000012'
  const NOTE = 'ru000000-0000-4000-a000-000000000013'
  /** Under the Library: the row, a field holding it under a label of your own, and a mention of it by its name. */
  const rows =
    `*** Rate =1+2\n${drawer(RATE)}` +
    `*** Ana\n${drawer(HOLDER, `:spouse: [[id:${RATE}][Rate]]\n`)}` +
    `*** See [[id:${RATE}][Rate =1+2]]\n${drawer(NOTE)}`
  const RATED = SOURCE.replace('** Properties\n', `${rows}** Properties\n`)
  /** The value's label as the index keeps it: empty while it follows the name (EA15b part 2). */
  const stored = (ctx: Ctx) => ctx.db.prepare('SELECT value FROM block_property_values WHERE ref_block_id = ?').pluck().get(RATE)
  const mention = (label: string) => `See [[id:${RATE}][${label}]]`
  const kindAndText = (ctx: Ctx, content: string, before: BlockKind | null, after: BlockKind | null, keepLabels = false) =>
    applyOutlineEdit(ctx, {
      ops: [{ kind: 'text', blockId: RATE, content, before: text(ctx, RATE), at: Date.now(), rowKind: { before, after }, ...(keepLabels ? { keepLabels: true as const } : {}) }],
    })

  it('by the kind alone: a label of your own the new name equals follows it, a mention takes it, and the undo puts both back', () => {
    withIndex(RATED, ctx => {
      expect([stored(ctx), text(ctx, NOTE)]).toEqual(['Rate', mention('Rate =1+2')])
      setBlockKind(ctx, RATE, FORMULA_KIND)
      expect([stored(ctx), text(ctx, NOTE)]).toEqual(['', mention('Rate')])
      const receipt = present(takeRelabelReceipt(ctx.db, RATE))
      setBlockKind(ctx, RATE, null, { labels: 'keep' })
      restoreLabels(ctx, receipt)
      expect([stored(ctx), text(ctx, NOTE)]).toEqual(['Rate', mention('Rate =1+2')])
      // The redo follows again.
      setBlockKind(ctx, RATE, FORMULA_KIND)
      expect([stored(ctx), text(ctx, NOTE)]).toEqual(['', mention('Rate')])
    })
  })

  it('with the text in one write: the labels follow once, from the name under the kind it had, and the undo puts them back', () => {
    withIndex(RATED, ctx => {
      kindAndText(ctx, 'Rate =1+2', null, FORMULA_KIND)
      expect([stored(ctx), text(ctx, NOTE)]).toEqual(['', mention('Rate')])
      const receipt = present(takeRelabelReceipt(ctx.db, RATE))
      kindAndText(ctx, 'Rate =1+2', FORMULA_KIND, null, true)
      restoreLabels(ctx, receipt)
      expect([stored(ctx), text(ctx, RATE), text(ctx, NOTE)]).toEqual(['Rate', 'Rate =1+2', mention('Rate =1+2')])
      // A new text with the kind: the mention said the plain row's name, which the formula's replaces.
      kindAndText(ctx, 'Rate =2+2', null, FORMULA_KIND)
      expect([stored(ctx), text(ctx, NOTE)]).toEqual(['', mention('Rate')])
    })
  })
})

// A tag's text formula row in the keeper (docs/plans/built-text.md D1, D2,
// stage 4): it works out each row's text, so it has no value of its own and
// shows the reason `title`; a property set by a formula or a variable that it
// reads is named in its error; Typed again, or the row trashed, makes it an
// ordinary formula row, and the tag's next formula row takes its place.

import { describe, expect, it } from 'vitest'
import { FORMULA_KIND, formulaShown, formulaRowShown, type FormulaSlotShape } from '@aleph/shared'
import { withIndex } from '../../../test-support/with-index.js'
import { ADA, DAY, KICKOFF, MADE, MEETING, MEETING_FORMULA, ORG, own, PEOPLE, STANDUP, TOTAL } from '../../../test-support/built-text-workspace.js'
import { ChangeSets } from '../change-sets.js'
import { updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { writeDefinitionRow } from './definition-rows.js'
import { formulaCandidates, formulaFits } from './formula-candidates.js'
import { formulaFieldCandidates } from './formula-field-candidates.js'
import { FormulaKeeper } from './formula-kept.js'
import { addTagProperty } from './tag-schema.js'
import { setTagTextBy } from './tag-text.js'
import { trashBlock } from './trash.js'

const OPTIONS = { decimalMark: '.' as const, separator: ';' as const }

/** The index with a keeper beside it, each change set given to it as the session's drain gives it. */
async function withKeeper(fn: (ctx: Ctx, keeper: FormulaKeeper, step: () => string[]) => void | Promise<void>): Promise<void> {
  await withIndex(ORG, async (ctx) => {
    const changes = new ChangeSets(ctx.db)
    changes.install()
    const keeper = new FormulaKeeper({ searchRows: async () => null })
    const kept: Ctx = { ...ctx, formulas: keeper }
    const step = (): string[] => {
      const body = changes.drain()
      return body === null ? [] : keeper.take(kept, body)
    }
    keeper.open(kept)
    await keeper.settled()
    await fn(kept, keeper, step)
  })
}

const valueOf = (keeper: FormulaKeeper, row: string) => {
  const fact = keeper.fact(row)
  return fact !== undefined && 'value' in fact ? fact.value : fact
}

describe('a tag’s text formula row in the keeper (D1, D2)', () => {
  it('has no value of its own while its tag builds with it, and an ordinary one once Text is Typed', async () => {
    await withKeeper((ctx, keeper, step) => {
      const row = setTagTextBy(ctx, STANDUP, 'typed') ?? setTagTextBy(ctx, STANDUP, 'formula')
      expect(row).not.toBeNull()
      const id = row?.block.id ?? ''
      step()
      expect(valueOf(keeper, id)).toEqual({ kind: 'error', code: '#VALUE!', why: 'title' })
      expect(formulaRowShown('=THIS', { kind: 'error', code: '#VALUE!', why: 'title' }, OPTIONS).shown.error?.words).toBe(
        'A tag’s text formula builds each row’s text, so it has no value of its own.',
      )
      setTagTextBy(ctx, STANDUP, 'typed')
      expect(step()).toContain(id)
      expect(valueOf(keeper, id)).not.toMatchObject({ why: 'title' })
    })
  })

  it('names a refused read in its words: one the parse finds, and a property set by a formula or a variable', async () => {
    await withKeeper((ctx, keeper, step) => {
      const row = writeDefinitionRow(ctx, MEETING, MEETING_FORMULA, FORMULA_KIND).block.id
      step()
      expect(valueOf(keeper, row)).toEqual({ kind: 'error', code: '#VALUE!', why: 'title' })
      updateBlock(ctx, row, '=PARENT', null)
      step()
      const parent = valueOf(keeper, row)
      expect(formulaRowShown('=PARENT', parent as never, OPTIONS).shown.error?.words).toBe(
        'A tag’s text formula reads only the row it builds, and PARENT reads beyond it. Take it out.',
      )
      updateBlock(ctx, row, `=${own(TOTAL, 'total')}`, null)
      step()
      const total = valueOf(keeper, row)
      expect(total).toEqual({ kind: 'error', code: '#VALUE!', why: 'title', read: { kind: 'set-by', by: 'a formula' } })
      expect(formulaShown(total as never, OPTIONS).error?.words).toBe(
        'A tag’s text formula reads only the row it builds, and a property set by a formula reads beyond it. Take it out.',
      )
      updateBlock(ctx, row, `=TEXT(${own(MADE, 'made')}; "d mmm")`, null)
      step()
      expect(valueOf(keeper, row)).toMatchObject({ read: { kind: 'set-by', by: '“Block created”' } })
    })
  })

  it('passes to the tag’s next formula row when its own goes to the Trash', async () => {
    await withKeeper((ctx, keeper, step) => {
      const first = writeDefinitionRow(ctx, MEETING, '=THIS', FORMULA_KIND).block.id
      const second = writeDefinitionRow(ctx, MEETING, '=1+1', FORMULA_KIND).block.id
      step()
      expect(valueOf(keeper, first)).toMatchObject({ why: 'title' })
      expect(valueOf(keeper, second)).toEqual({ kind: 'number', value: 2 })
      trashBlock(ctx, first)
      expect(step()).toContain(second)
      expect(valueOf(keeper, second)).toMatchObject({ why: 'title' })
    })
  })
})

const ANY: FormulaSlotShape = { shape: 'value', takes: 'any' }
const linkTo = (at: string): { readonly link: string } => ({ link: at })

describe('the picker in a tag’s text formula (D1, D2)', () => {
  it('offers the tag’s fields you fill in as [@…], and no node, tag or field a formula or a variable sets', async () => {
    await withKeeper(async (ctx, _keeper, step) => {
      addTagProperty(ctx, 'meeting', TOTAL)
      addTagProperty(ctx, 'meeting', MADE)
      const row = writeDefinitionRow(ctx, MEETING, '=', FORMULA_KIND).block.id
      step()
      const offered = (query: string) => formulaCandidates(ctx, row, query, ANY).map((c) => [c.as, c.label])
      expect(offered('')).toEqual([
        ['field', 'people'],
        ['field', 'when'],
      ])
      // Kickoff and Ada are nodes, which the formula never reads.
      expect(offered('Kick')).toEqual([])
      expect(offered('Ada')).toEqual([])
      expect(offered('wh')).toEqual([['field', 'when']])
      const brackets = await formulaFieldCandidates(ctx, row, 'this', '', true)
      expect(brackets.map((d) => d.name)).toEqual(['people', 'when'])
      expect(await formulaFieldCandidates(ctx, row, linkTo(KICKOFF), '')).toEqual([])
    })
  })

  it('takes a pointed node only where it stands for a field of the tag', async () => {
    await withKeeper((ctx, _keeper, step) => {
      const row = writeDefinitionRow(ctx, MEETING, '=', FORMULA_KIND).block.id
      step()
      // A property's own block stands for it; Total is no field of #meeting.
      const fits = formulaFits(ctx, row, ANY, [KICKOFF, ADA, PEOPLE, DAY, TOTAL])
      expect(Object.values(fits).map((f) => [f.as, 'name' in f ? f.name : undefined])).toEqual([
        ['field', 'people'],
        ['field', 'when'],
      ])
    })
  })
})

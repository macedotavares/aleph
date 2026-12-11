// A formula row's text and kind written by the main process (FX2,
// docs/plans/fx2-formula-rows.md 2.5): `updateBlock` keeps a formula's text
// in its one stored form whoever writes it, and a gesture's text op carrying
// the row's kind writes both, or nothing when the kind moved since the
// window read it.

import { describe, expect, it } from 'vitest'
import { DEFAULT_WORKSPACE_SETTINGS, FORMULA_KIND, formulaOptionsFor, formulaStoredText, numbersFor } from '@aleph/shared'
import { writeSettingsToIndex } from '../workspace-settings.js'
import { withIndex } from '../../../test-support/with-index.js'
import { getBlock } from './block-reads.js'
import { updateBlock } from './block-edits.js'
import { applyOutlineEdit } from './outline-edit.js'
import { setBlockKind } from './search.js'
import type { Ctx } from './context.js'

const STAMP = '[2026-12-09 Wed 10:00]'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
const HOME = '00000000-0000-0000-0000-000000000008'
const ROW = 'f7000000-0000-4000-a000-000000000001'
const RENT = 'f7000000-0000-4000-a000-000000000002'

const SOURCE = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` + `** Home\n${drawer(HOME)}` + `*** Rent\n${drawer(RENT)}` + `*** \n${drawer(ROW)}`

/** The zero-width space Org's escape puts after a marker. */
const ZWSP = String.fromCharCode(0x200b)
const at = Date.UTC(2026, 11, 9, 10, 5)
const make = { kind: 'text', blockId: ROW, content: '=', before: '', at, rowKind: { before: null, after: FORMULA_KIND } } as const

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  return withIndex(SOURCE, fn)
}

describe('a formula row written by the main process', () => {
  it('makes an empty row a formula, its kind and its text in one edit, and plain again', () => {
    withCtx((ctx) => {
      applyOutlineEdit(ctx, { ops: [make] })
      expect(getBlock(ctx, ROW)).toMatchObject({ kind: FORMULA_KIND, content: '=', updatedAt: at })
      applyOutlineEdit(ctx, { ops: [{ ...make, content: '', before: '=', rowKind: { before: FORMULA_KIND, after: null } }] })
      expect(getBlock(ctx, ROW)).toMatchObject({ kind: null, content: '' })
    })
  })

  it('refuses the edit whole when the row’s kind moved since the window read it', () => {
    withCtx((ctx) => {
      setBlockKind(ctx, ROW, 'code')
      expect(() => applyOutlineEdit(ctx, { ops: [make] })).toThrow(/kind changed/)
      expect(getBlock(ctx, ROW)).toMatchObject({ kind: 'code', content: '' })
    })
  })

  it('keeps a formula’s text in its stored form whoever writes it: capitals, `;`, and Org’s escape before a link', () => {
    withCtx((ctx) => {
      applyOutlineEdit(ctx, { ops: [make] })
      const typed = `Rent share =if([[id:${RENT}][Rent]]="paid", 1, 0)`
      const stored = updateBlock(ctx, ROW, typed, null).content
      expect(stored).toBe(formulaStoredText(typed, formulaOptionsFor('.')))
      expect(stored).toContain(`=${ZWSP}IF([[id:${RENT}][Rent]]="paid"; 1; 0)`)
      // A plain row keeps its text as typed.
      expect(updateBlock(ctx, RENT, 'Rent =if(1, 2, 3)', null).content).toBe('Rent =if(1, 2, 3)')
    })
  })

  it('reads a comma workspace’s typing: its decimals and `;` are kept with a point, and a point workspace’s `;` choice is read too', () => {
    withCtx((ctx) => {
      applyOutlineEdit(ctx, { ops: [make] })
      writeSettingsToIndex(ctx.db, { ...DEFAULT_WORKSPACE_SETTINGS, numbers: numbersFor(',') }, 1)
      expect(updateBlock(ctx, ROW, 'Tax =sum(0,23; 2)', null).content).toBe('Tax =SUM(0.23; 2)')
      writeSettingsToIndex(ctx.db, { ...DEFAULT_WORKSPACE_SETTINGS, numbers: numbersFor('.', ';') }, 2)
      expect(updateBlock(ctx, ROW, 'Tax =sum(0.23; 2)', null).content).toBe('Tax =SUM(0.23; 2)')
    })
  })
})

// A formula in a sentence (FX5, docs/plans/fx5-formulas-in-a-sentence.md 2.10):
// `updateBlock` stores each one as the window's serialiser writes it, whoever
// wrote the row (the MCP, a paste), and reads the index's settings only for a
// text that holds `{=`.
describe('a formula in a sentence written by the main process', () => {
  it('keeps each one in its stored form, with the escapes the file needs, and the same when written again', () => {
    withCtx((ctx) => {
      expect(updateBlock(ctx, ROW, `we have {=sum([[id:${RENT}][Rent]] , 2)} left`, null).content).toBe(`we have {=SUM([[id:${RENT}][Rent]] ; 2)} left`)
      const stored = updateBlock(ctx, ROW, `we have {=sum([[id:${RENT}][Rent]],2)*2} left, a=.`, null).content
      // Emacs would read verbatim from the formula's `=` to the last one: a zero-width space after it.
      expect(stored).toBe(`we have {=${ZWSP}SUM([[id:${RENT}][Rent]];2)*2} left, a=.`)
      expect(updateBlock(ctx, ROW, stored, null).content).toBe(stored)
      expect(getBlock(ctx, ROW)).toMatchObject({ kind: null, content: stored })
    })
  })

  it('writes a text with no {= byte for byte', () => {
    withCtx((ctx) => {
      for (const text of ['plain  text', `a  \`b\` =c= ~d~ ${ZWSP} *e* {1;2} {${ZWSP}=1}`, 'half {= open']) {
        expect(updateBlock(ctx, ROW, text, null).content, JSON.stringify(text)).toBe(text)
      }
    })
  })

  it('reads a comma workspace’s typing, and leaves a text already stored as it is', () => {
    withCtx((ctx) => {
      writeSettingsToIndex(ctx.db, { ...DEFAULT_WORKSPACE_SETTINGS, numbers: numbersFor(',') }, 1)
      const stored = updateBlock(ctx, ROW, 'tax {=round(0,23*[[id:' + RENT + '][Rent]]; 2)} due', null).content
      expect(stored).toBe(`tax {=ROUND(0.23*[[id:${RENT}][Rent]]; 2)} due`)
      expect(updateBlock(ctx, ROW, stored, null).content).toBe(stored)
    })
  })

  it('leaves the braces of a formula row and of a code block their own', () => {
    withCtx((ctx) => {
      setBlockKind(ctx, RENT, 'code')
      expect(updateBlock(ctx, RENT, 'x {=sum(1,2)} `y`', null).content).toBe('x {=sum(1,2)} `y`')
      applyOutlineEdit(ctx, { ops: [make] })
      const typed = 'Odd =1+{=sum(1,2)}'
      expect(updateBlock(ctx, ROW, typed, null).content).toBe(formulaStoredText(typed, formulaOptionsFor('.')))
    })
  })
})

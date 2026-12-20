import { describe, expect, it } from 'vitest'
import type { FormulaCaret, FormulaOptions } from '../types/formula.js'
import { FILE_FORMULA_OPTIONS, formulaOptionsFor } from './canonical.js'
import { formulaSlotAt } from './slot.js'

const POINT_COMMA: FormulaOptions = formulaOptionsFor('.')
const COMMA_MARK: FormulaOptions = formulaOptionsFor(',')

/** A place written `shape, takes`; a call `NAME, arg`. */
type Row = [text: string, slot: string | null, word: string | null, call: string | null, options?: FormulaOptions]

// The plan's table (docs/plans/fx3-picking-and-pointing.md, step 2), then a few more.
const TABLE: Row[] = [
  ['=|', 'value, any', null, null],
  ['=SU|', 'value, any', 'SU', null],
  ['=SUM(|', 'either, number', null, 'SUM, 0'],
  ['=SUM(1;|', 'either, number', null, 'SUM, 1'],
  ['=SUM(CHILD|', 'either, number', 'CHILD', 'SUM, 0'],
  ['=SUM(|+1)', 'value, number', null, 'SUM, 0'],
  ['=ROUND(1;|', 'value, number', null, 'ROUND, 1'],
  ['=IF(|', 'value, test', null, 'IF, 0'],
  ['=IF(1;|', 'value, any', null, 'IF, 1'],
  ['=IF("ab|', null, null, 'IF, 0'],
  ['=SUMIF(|', 'list, any', null, 'SUMIF, 0'],
  ['=[[id:a][A]]+|', 'value, number', null, null],
  ['=[[id:a][A]]|', null, null, null],
  ['=[[id:a][A]] & |', 'value, any', null, null],
  ['=-|', 'value, number', null, null],
  ['=SUM(1)+ABS(|', 'value, number', null, 'ABS, 0'],
  ['=TODAY(|', null, null, 'TODAY, 0'],
  ['=12 SU|', null, null, null],
  ['Ren|t =800', null, null, null],
  ['Rent =8|', null, null, null],
  ['=SUM(ABOVE[|', null, null, 'SUM, 0'],
  ['=SUM(1,5;|', 'either, number', null, 'SUM, 1', COMMA_MARK],
  ['=SUM(1,|', 'either, number', null, 'SUM, 1', POINT_COMMA],
  ['=FOO(|', 'value, any', null, null],
  // More.
  ['Total =SUM(|', 'either, number', null, 'SUM, 0'],
  ['=sum(|', 'either, number', null, 'SUM, 0'],
  ['=SUM(SU|+1)', 'value, number', 'SU', 'SUM, 0'],
  ['=SUM(SU|', 'either, number', 'SU', 'SUM, 0'],
  ['=SUM((|', 'value, any', null, 'SUM, 0'],
  ['=SUM(1*|', 'value, number', null, 'SUM, 0'],
  ['=SUM(1;2|', null, null, 'SUM, 1'],
  ['=AND(|', 'either, test', null, 'AND, 0'],
  ['=IF(1;2;3;|', null, null, 'IF, 3'],
  ['=IF(1;2;|', 'value, any', null, 'IF, 2'],
  ['=1 > |', 'value, any', null, null],
  ['="a" & -|', 'value, number', null, null],
  ['=12%|', null, null, null],
  ['=12%+|', 'value, number', null, null],
  ['=ABS(SUM(1;|', 'either, number', null, 'SUM, 1'],
  ['=ABS(SUM(1);|', null, null, 'ABS, 1'],
  ['=ABS(FOO(|', 'value, any', null, 'ABS, 0'],
  ['=SUM(ABOVE[[[id:f][F]]]+|', 'value, number', null, 'SUM, 0'],
  ['=SUM([[id:a][Gro|', null, null, 'SUM, 0'],
  ['=1;|', null, null, null],
  ['=1 2+|', null, null, null],
  // The list functions and LET (FX6).
  ['=FILTER(|', 'list, any', null, 'FILTER, 0'],
  ['=FILTER(CHILDREN;|', 'list, test', null, 'FILTER, 1'],
  ['=FILTER(CHILDREN;CHILDREN>1;|', 'value, any', null, 'FILTER, 2'],
  ['=FILTER(CHILDREN;CHILDREN>|', 'value, any', null, 'FILTER, 1'],
  ['=SUM(FILTER(|', 'list, any', null, 'FILTER, 0'],
  ['=SORT(CHILDREN;|', 'value, number', null, 'SORT, 1'],
  ['=SORT(CHILDREN;1;|', 'value, number', null, 'SORT, 2'],
  ['=SORT(CHILDREN;1;1;|', null, null, 'SORT, 3'],
  ['=UNIQUE(CHILDREN;|', 'value, test', null, 'UNIQUE, 1'],
  // SORTBY's by and order take turns.
  ['=SORTBY(|', 'list, any', null, 'SORTBY, 0'],
  ['=SORTBY(CHILDREN;|', 'list, any', null, 'SORTBY, 1'],
  ['=SORTBY(CHILDREN;ABOVE;|', 'value, number', null, 'SORTBY, 2'],
  ['=SORTBY(CHILDREN;ABOVE;1;AB|', 'list, any', 'AB', 'SORTBY, 3'],
  ['=SORTBY(CHILDREN;ABOVE;1;ABOVE;|', 'value, number', null, 'SORTBY, 4'],
  // LET's first name is typed by hand: no place. After it, a value, then the calculation or one more name.
  ['=LET(|', null, null, 'LET, 0'],
  ['=LET(ro|', null, null, 'LET, 0'],
  ['=LET(r;|', 'either, any', null, 'LET, 1'],
  ['=LET(r;CHILD|', 'either, any', 'CHILD', 'LET, 1'],
  ['=LET(r;CHILDREN;|', 'either, any', null, 'LET, 2'],
  ['=LET(r;CHILDREN;s;|', 'either, any', null, 'LET, 3'],
  ['=LET(r;CHILDREN;SUM(|', 'either, number', null, 'SUM, 0'],
  ['=LET(r;CHILDREN;r|', 'either, any', 'r', 'LET, 2'],
  ['=LET(r;CHILDREN;r)+|', 'value, number', null, null],
  // The graph functions take a node, and REFS a property's name after it (FX6, D10, D11).
  ['=REFS(|', 'node, any', null, 'REFS, 0'],
  ['=REFS(TH|', 'node, any', 'TH', 'REFS, 0'],
  ['=REFS(THIS;|', 'field, any', null, 'REFS, 1'],
  ['=REFS(THIS;[[[id:p][Attendees]]])+|', 'value, number', null, null],
  ['=REFS(THIS;[[[id:p][Attendees]]];|', null, null, 'REFS, 2'],
  ['=COUNT(DESCENDANTS(|', 'node, any', null, 'DESCENDANTS, 0'],
  ['=SUM(LINKS(PARENT)[[[id:f][F]]];|', 'either, number', null, 'SUM, 1'],
  ['=PLACES(THIS;|', null, null, 'PLACES, 1'],
  ['=IF("a;b";|', 'value, any', null, 'IF, 1'],
  ['=IF("ab|c";', null, null, 'IF, 0'],
]

function slotText(caret: FormulaCaret): string | null {
  return caret.slot === null ? null : `${caret.slot.shape}, ${caret.slot.takes}`
}

describe('formulaSlotAt', () => {
  it.each(TABLE)('%s', (marked, slot, word, call, options = FILE_FORMULA_OPTIONS) => {
    const caret = marked.indexOf('|')
    const text = marked.slice(0, caret) + marked.slice(caret + 1)
    const got = formulaSlotAt(text, caret, options)
    expect(slotText(got)).toBe(slot)
    expect(got.word?.text ?? null).toBe(word)
    expect(got.word === null ? null : text.slice(got.word.from, got.word.to)).toBe(word)
    expect(got.word === null || got.word.to === caret).toBe(true)
    expect(got.call === null ? null : `${got.call.name}, ${got.call.arg}`).toBe(call)
  })

  it('says where the call’s name and its parenthesis are', () => {
    const text = 'Total =SUM(1)+abs(2;'
    expect(formulaSlotAt(text, text.length, FILE_FORMULA_OPTIONS).call).toEqual({ name: 'ABS', from: 14, open: 17, arg: 1 })
  })

  it('reads a link whose label holds spaces as one operand', () => {
    const text = '=[[id:a][Food and drink]] + '
    expect(formulaSlotAt(text, text.length, FILE_FORMULA_OPTIONS).slot).toEqual({ shape: 'value', takes: 'number' })
  })

  describe('inside a property’s brackets (FX4)', () => {
    const INVOICES: { readonly link: string } = { link: 'inv' }
    const at = (marked: string, options = FILE_FORMULA_OPTIONS): FormulaCaret => {
      const caret = marked.indexOf('|')
      return formulaSlotAt(marked.slice(0, caret) + marked.slice(caret + 1), caret, options)
    }

    it.each([
      ['=[@Pr|', 'this', 'Pr', true],
      ['=[@|', 'this', '', true],
      ['=[@Unit pr|', 'this', 'Unit pr', true],
      ['=[@Pr|ice]*2', 'this', 'Pr', true],
      // A `[` where a value is due reads THIS's, as `[@` (backlog #1556).
      ['=[|', 'this', '', true],
      ['=[Pr|', 'this', 'Pr', true],
      ['=[@[[id:p][Price]]]*[Qu|', 'this', 'Qu', true],
      ['=SUM(1;[|', 'this', '', true],
      ['=1+THIS[Q|', 'this', 'Q', true],
      ['=SUM(CHILDREN[To|', 'children', 'To', false],
      ['=SUM(ABOVE[|', 'above', '', false],
      ['=SUM([[id:inv][Invoices]][To|', INVOICES, 'To', false],
      ['=SUM([[id:inv][Invoices]][ To|', INVOICES, 'To', false],
      // A node's own where one value is taken, its rows' where a list is (#1576).
      ['=[[id:inv][Invoices]][To|', INVOICES, 'To', true],
      ['=PARENT[|', 'parent', '', true],
      ['=PARENT[@Un|', 'parent', 'Un', true],
      ['=SUM(PARENT[|', 'parent', '', false],
      ['=ANCESTOR(2)[|', { ancestor: { levels: 2 } }, '', true],
      ['=ANCESTOR([[id:m][meeting]])[@Da|', { ancestor: { tag: 'm' } }, 'Da', true],
      ['=ANCESTOR(1+1)[|', { ancestor: null }, '', true],
      ['=SUM(ANCESTOR(3)[|', { ancestor: { levels: 3 } }, '', false],
    ] as const)('%s', (marked, of, word, own) => {
      const caret = at(marked)
      expect(caret.field).toEqual({ of, word, own })
      expect(caret.slot).toBeNull()
      expect(caret.word).toBeNull()
    })

    it('opens ANCESTOR’s call with a place for its count or tag (#1576)', () => {
      const caret = at('=ANCESTOR(|')
      expect(caret.call).toEqual({ name: 'ANCESTOR', from: 1, open: 9, arg: 0 })
      expect(caret.slot).toEqual({ shape: 'value', takes: 'level' })
    })

    it('reads no field after CHILDREN[@ or ABOVE[@, which name no one node (#1576)', () => {
      expect(at('=SUM(CHILDREN[@To|').field).toBeNull()
    })

    it('opens every property in the brackets of a property’s name, after REFS(x; : no node’s own, so no @ (FX6, D11)', () => {
      const all = (word: string) => ({ of: 'all', word, own: false })
      expect(at('=REFS(THIS;[|').field).toEqual(all(''))
      expect(at('=REFS(THIS;[Att|').field).toEqual(all('Att'))
      expect(at('=REFS(THIS; [ Att|').field).toEqual(all('Att'))
      expect(at('=COUNT(REFS([[id:inv][Invoices]];[|').field).toEqual(all(''))
      // In a place that takes one value too: the name is no value read on a node.
      expect(at('=1+COUNT(REFS(PARENT;[Att|').field).toEqual(all('Att'))
      for (const marked of ['=REFS(THIS;[|', '=REFS(THIS;[Att|', '=COUNT(REFS([[id:inv][Invoices]];[|']) {
        expect(at(marked).slot, marked).toBeNull()
        expect(at(marked).word, marked).toBeNull()
        expect(at(marked).call?.name, marked).toBe('REFS')
      }
      // `[@` there is THIS's value, which names no property: nothing is offered for it.
      expect(at('=REFS(THIS;[@Att|').field).toBeNull()
      // The brackets after the list it gives, and after SIBLINGS and ANCESTORS, offer no property yet.
      expect(at('=SUM(REFS(THIS)[Ho|').field).toBeNull()
      expect(at('=SUM(SIBLINGS[Ho|').field).toBeNull()
      expect(at('=ANCESTORS[|').field).toBeNull()
      expect(at('=REFS(THIS;[[[id:p][Attendees]]|').field).toBeNull()
    })

    it('keeps the call around the brackets', () => {
      expect(at('=SUM([[id:inv][Invoices]][To|').call).toEqual({ name: 'SUM', from: 1, open: 4, arg: 0 })
    })

    it('is null once a link is in the brackets, after they close, and outside them', () => {
      expect(at('=[@[[id:p][Price]]|').field).toBeNull()
      expect(at('=[@Price]|').field).toBeNull()
      expect(at('=[@Price]*|').field).toBeNull()
      expect(at('=SUM(|').field).toBeNull()
      expect(at('=SU|').field).toBeNull()
    })

    it('is null for brackets after anything but a link or a positional word', () => {
      // A call's and a LET name's brackets offer no property yet (FX6): no field, and no place inside them.
      for (const marked of ['=FILTER(CHILDREN;CHILDREN>1)[To|', '=LET(r;CHILDREN;r[To|', '=LET(r;CHILDREN;r[@To|', '=SUM(SORT(CHILDREN)[|']) {
        expect(at(marked).field, marked).toBeNull()
        expect(at(marked).slot, marked).toBeNull()
      }
      expect(at('=SUM(1)[To|').field).toBeNull()
      expect(at('=FOO[To|').field).toBeNull()
      expect(at('=2[To|').field).toBeNull()
    })
  })

  it('reads nothing with no = or with the caret before it', () => {
    const none = { slot: null, word: null, call: null, field: null }
    expect(formulaSlotAt('Rent 800', 4, FILE_FORMULA_OPTIONS)).toEqual(none)
    expect(formulaSlotAt('=1+', 0, FILE_FORMULA_OPTIONS)).toEqual(none)
  })
})

import { describe, expect, it } from 'vitest'
import { findCodeSpans, ZWSP } from '../org-code.js'
import { readStyled } from '../org-inline.js'
import { formatOrgLink } from '../org-label.js'
import type { FormulaNode } from '../types/formula.js'
import { FILE_FORMULA_OPTIONS, formulaOptionsFor } from './canonical.js'
import { parseFormula } from './parse.js'
import { escapeFormulaMarkup, formulaShownText, formulaStoredText, withoutEscapes } from './stored.js'

const DOT = formulaOptionsFor('.')
const COMMA = formulaOptionsFor(',')
const status = formatOrgLink('a', 'Status')

// The headings of the plan's section 1 (docs/plans/fx2-formula-rows.md),
// each measured with Emacs: the first four read as markup unescaped.
const MEASURED = [
  `=IF(${status}="done";1;0)`,
  `=${formatOrgLink('a', 'A')}=${formatOrgLink('b', 'B')}`,
  '=IF("a"="a";1;0)',
  '=2 *3* 4',
  '=SUM(ABOVE)',
  'Rent =800',
]

/** Whether Aleph's scanner, every character read as text (links too), finds any markup. */
function readsMarkup(text: string): boolean {
  if (findCodeSpans(text).length > 0) return true
  return readStyled([{ kind: 'text', text }]).some((p) => p.kind !== 'text' || p.em.length > 0)
}

/** The tree without the places its nodes sit at, which an escape moves. */
function shape(n: FormulaNode | null | undefined): unknown {
  return JSON.parse(JSON.stringify(n ?? null, (k, v: unknown) => (k === 'from' || k === 'to' ? undefined : v)))
}

describe('escapeFormulaMarkup', () => {
  it('leaves nothing Org reads as markup, links read as characters', () => {
    expect(MEASURED.slice(0, 4).every(readsMarkup)).toBe(true)
    for (const text of MEASURED) expect(readsMarkup(escapeFormulaMarkup(text))).toBe(false)
  })

  it('puts the space right after the marker that would open a span', () => {
    expect(escapeFormulaMarkup(`=IF(${status}="done";1;0)`)).toBe(`=${ZWSP}IF(${status}="done";1;0)`)
    expect(escapeFormulaMarkup('=2 *3* 4')).toBe(`=2 *${ZWSP}3* 4`)
  })

  it('leaves a text Org reads as text as it is', () => {
    expect(escapeFormulaMarkup('=SUM(ABOVE)')).toBe('=SUM(ABOVE)')
    expect(escapeFormulaMarkup('Rent =800')).toBe('Rent =800')
    expect(escapeFormulaMarkup('=10/2/5')).toBe('=10/2/5')
  })

  it('escapes a marker its own escape opens, until none opens', () => {
    const out = escapeFormulaMarkup('=1 **2** 3')
    expect(readsMarkup(out)).toBe(false)
    expect(out.replaceAll(ZWSP, '')).toBe('=1 **2** 3')
  })

  it('never writes inside a link', () => {
    const link = formatOrgLink('x', 'a *b* c')
    const out = escapeFormulaMarkup(`=LEN(${link})`)
    expect(out).toContain(link)
  })

  it('gives the same tree, and the same values to strings', () => {
    for (const text of [...MEASURED, '="a *b* c"&"x=y=z"', 'Due =IF(1=1;"*soon*";"=later=")']) {
      const escaped = escapeFormulaMarkup(text)
      expect(shape(parseFormula(escaped, FILE_FORMULA_OPTIONS)?.body)).toEqual(shape(parseFormula(text, FILE_FORMULA_OPTIONS)?.body))
      expect(parseFormula(escaped, FILE_FORMULA_OPTIONS)?.name).toBe(parseFormula(text, FILE_FORMULA_OPTIONS)?.name)
    }
  })
})

describe('formulaStoredText and formulaShownText', () => {
  it('stores names in capitals, ; between arguments, numbers with a point, and the escape', () => {
    expect(formulaStoredText('=if(1,5>1;"yes";"no")', COMMA)).toBe('=IF(1.5>1;"yes";"no")')
    expect(formulaStoredText(`=if(${status}="done", 1, 0)`, DOT)).toBe(`=${ZWSP}IF(${status}="done"; 1; 0)`)
    expect(formulaStoredText('Tax =round(0.23*2, 1)', DOT)).toBe('Tax =ROUND(0.23*2; 1)')
  })

  it('shows the workspace marks and no escapes', () => {
    const stored = `=${ZWSP}IF(${status}="done";1.5;0)`
    expect(formulaShownText(stored, COMMA)).toBe(`=IF(${status}="done";1,5;0)`)
    expect(formulaShownText(stored, DOT)).toBe(`=IF(${status}="done",1.5,0)`)
  })

  it('keeps a link label escape, which a link needs to end where it should', () => {
    const draft = formatOrgLink('d', 'Q1 [draft]')
    expect(draft).toContain(ZWSP)
    expect(formulaShownText(formulaStoredText(`=LEN(${draft})`, DOT), DOT)).toBe(`=LEN(${draft})`)
  })

  it('goes from shown to stored and back to the same text, at either mark', () => {
    const typed = [`=IF(${status}="done",1,0)`, 'Yearly =sum(above)*12', '=2 *3* 4', '=round(1.25, 1)', '="a *b* c"', '=1+']
    for (const options of [DOT, COMMA]) {
      for (const t of typed) {
        const text = options === COMMA ? t.replaceAll(',', ';').replace('1.25', '1,25') : t
        const stored = formulaStoredText(text, options)
        const shown = formulaShownText(stored, options)
        expect(formulaStoredText(shown, options)).toBe(stored)
        expect(formulaShownText(formulaStoredText(shown, options), options)).toBe(shown)
      }
    }
  })

  it('keeps a name typed in a property’s brackets as typed, through the escape and back (FX4)', () => {
    // Typed, then shown: function names and words in capitals, the name in brackets as typed.
    const pairs: Array<[string, string]> = [
      ['=[@unit price]*[@sum]', '=[@unit price]*[@sum]'],
      ['=sum(above[net *total*])', '=SUM(ABOVE[net *total*])'],
      ['=[@a_b_c]+[@/x/]', '=[@a_b_c]+[@/x/]'],
      ['=[@=odd=]', '=[@=odd=]'],
      [`=sum(${status}[price, net])`, `=SUM(${status}[price, net])`],
    ]
    for (const options of [DOT, COMMA]) {
      for (const [typed, shown] of pairs) {
        const stored = formulaStoredText(typed, options)
        expect(formulaShownText(stored, options)).toBe(shown)
        expect(shape(parseFormula(stored, FILE_FORMULA_OPTIONS)?.body)).toEqual(shape(parseFormula(shown, options)?.body))
      }
    }
    expect(readsMarkup(formulaStoredText('=sum(above[net *total*])', DOT))).toBe(false)
    expect(formulaStoredText('=[@unit price]*[@sum]', DOT)).toBe('=[@unit price]*[@sum]')
  })

  it('keeps PARENT, ANCESTOR and a node’s own field through the escape and back (#1576)', () => {
    const meeting = formatOrgLink('m1', 'meeting')
    const date = formatOrgLink('d1', 'Date')
    const pairs: Array<[string, string]> = [
      [`=parent[@${date}]*2`, `=PARENT[@${date}]*2`],
      [`=ancestor(${meeting})[@${date}]+7`, `=ANCESTOR(${meeting})[@${date}]+7`],
      ['=ancestor(2)[@*due*]', '=ANCESTOR(2)[@*due*]'],
      [`=this[@${date}]+${status}[@${date}]`, `=THIS[@${date}]+${status}[@${date}]`],
    ]
    for (const options of [DOT, COMMA]) {
      for (const [typed, shown] of pairs) {
        const stored = formulaStoredText(typed, options)
        expect(formulaShownText(stored, options)).toBe(shown)
        expect(formulaStoredText(shown, options)).toBe(stored)
        expect(shape(parseFormula(stored, FILE_FORMULA_OPTIONS)?.body)).toEqual(shape(parseFormula(shown, options)?.body))
        expect(readsMarkup(stored)).toBe(false)
      }
    }
  })

  it('keeps LET, its names and a property after a call or a name through the escape and back (FX6)', () => {
    const hours = formatOrgLink('h1', 'Hours')
    // Typed, then as the file keeps it, its escapes aside.
    const pairs: Array<[string, string]> = [
      ['=let(r; children; filter(r; r > 2))', '=LET(r; CHILDREN; FILTER(r; r > 2))'],
      [`=let(Open_rows; children; sum(Open_rows[${hours}]))`, `=LET(Open_rows; CHILDREN; SUM(Open_rows[${hours}]))`],
      [`=sum(filter(above; above[${status}]="open")[${hours}])`, `=SUM(FILTER(ABOVE; ABOVE[${status}]="open")[${hours}])`],
      ['=let(a_b; 2; c; a_b*2; a_b/c)', '=LET(a_b; 2; c; a_b*2; a_b/c)'],
      [`=let(n; ${status}; n[@${hours}])=let(m; 1; m)`, `=LET(n; ${status}; n[@${hours}])=LET(m; 1; m)`],
      ['=textjoin("|"; false; sort(unique(children); 1; -1))', '=TEXTJOIN("|"; FALSE; SORT(UNIQUE(CHILDREN); 1; -1))'],
    ]
    for (const options of [DOT, COMMA]) {
      for (const [typed, kept] of pairs) {
        const stored = formulaStoredText(typed, options)
        expect(withoutEscapes(stored)).toBe(kept)
        const shown = formulaShownText(stored, options)
        expect(formulaStoredText(shown, options)).toBe(stored)
        const body = parseFormula(stored, FILE_FORMULA_OPTIONS)?.body
        expect(body ?? null, stored).not.toBeNull()
        expect(shape(body)).toEqual(shape(parseFormula(shown, options)?.body))
        expect(readsMarkup(stored)).toBe(false)
      }
    }
  })

  it('keeps the graph functions, a property’s name and the two words through the escape and back (FX6)', () => {
    const hours = formatOrgLink('h1', 'Hours')
    // Typed, then as the file keeps it, its escapes aside.
    const pairs: Array<[string, string]> = [
      [`=count(refs(this; [${hours}]))`, `=COUNT(REFS(THIS; [${hours}]))`],
      ['=refs(parent; [Attendees])', '=REFS(PARENT; [Attendees])'],
      [`=sum(siblings[${hours}])/count(ancestors)`, `=SUM(SIBLINGS[${hours}])/COUNT(ANCESTORS)`],
      [
        `=sum(filter(descendants(this); descendants(this)[${status}]="open")[${hours}])`,
        `=SUM(FILTER(DESCENDANTS(THIS); DESCENDANTS(THIS)[${status}]="open")[${hours}])`,
      ],
      [`=count(links(${status})) * count(places(ancestor(2)))`, `=COUNT(LINKS(${status})) * COUNT(PLACES(ANCESTOR(2)))`],
    ]
    for (const options of [DOT, COMMA]) {
      for (const [typed, kept] of pairs) {
        const stored = formulaStoredText(typed, options)
        expect(withoutEscapes(stored)).toBe(kept)
        const shown = formulaShownText(stored, options)
        expect(formulaStoredText(shown, options)).toBe(stored)
        const body = parseFormula(stored, FILE_FORMULA_OPTIONS)?.body
        expect(body ?? null, stored).not.toBeNull()
        expect(shape(body)).toEqual(shape(parseFormula(shown, options)?.body))
        expect(readsMarkup(stored)).toBe(false)
      }
    }
  })

  it('stores the same text whichever mark it was typed at', () => {
    expect(formulaStoredText('=ROUND(1,25;1)', COMMA)).toBe(formulaStoredText('=ROUND(1.25,1)', DOT))
  })

  it('leaves a text that does not lex as typed, only its escape added', () => {
    expect(formulaStoredText('=1 # 2', DOT)).toBe('=1 # 2')
    expect(formulaShownText('=1 # 2', COMMA)).toBe('=1 # 2')
  })
})

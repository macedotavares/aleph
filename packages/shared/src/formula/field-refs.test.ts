import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '../org-label.js'
import type { FormulaOptions } from '../types/formula.js'
import { formulaFieldRefs, type FieldRef } from './field-refs.js'
import { parseFormula } from './parse.js'

const DOT: FormulaOptions = { decimalMark: '.', separator: ',' }
const PRICE = formatOrgLink('a', 'Unit price')
const QTY = formatOrgLink('b', 'Quantity')
const TOTAL = formatOrgLink('c', 'Total')
const INVOICE = formatOrgLink('d', 'invoice')
const MEETING = formatOrgLink('e', 'meeting')
const DATE = formatOrgLink('f', 'Date')

/** The references of a formula row's text, each as the text it spans and its kind. */
function refs(text: string): Array<[string, FieldRef['of']]> {
  return formulaFieldRefs(text, text.indexOf('=') + 1, DOT).map((r) => [text.slice(r.from, r.to), r.of])
}

/** The spans of the parsed tree's `field` nodes, in order. */
function parsedFields(text: string): Array<[number, number]> | null {
  const parsed = parseFormula(text, DOT)
  if (parsed?.error !== null) return null
  const out: Array<[number, number]> = []
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    if (typeof node !== 'object' || node === null) return
    const n = node as { kind?: unknown; from?: number; to?: number }
    if (n.kind === 'field' && n.from !== undefined && n.to !== undefined) out.push([n.from, n.to])
    for (const value of Object.values(node)) walk(value)
  }
  walk(parsed.body)
  return out.sort((x, y) => x[0] - y[0])
}

const SAMPLES = [
  `=[@${PRICE}]*[@${QTY}]`,
  `=SUM(${INVOICE}[${TOTAL}])`,
  `=SUM(CHILDREN[${TOTAL}])`,
  `=SUM(children[${TOTAL}])`,
  `=ABOVE[${TOTAL}]`,
  `=THIS[${PRICE}]`,
  `Total =[@${PRICE}]*[@${QTY}]`,
  `=[${PRICE}]`,
  `="[@${PRICE}]"`,
  `=[@ ${PRICE}]`,
  `=[@${PRICE} ]`,
  `=xCHILDREN[${TOTAL}]`,
  `=SUM(${INVOICE} [${TOTAL}])`,
  `=[@Unit price]`,
  `=[@${PRICE}`,
  `=[@${PRICE}]*(`,
  `=PARENT[@${PRICE}]`,
  `=SUM(PARENT[${TOTAL}])`,
  `=ANCESTOR(2)[@${PRICE}]`,
  `=ANCESTOR(${MEETING})[@${DATE}]+7`,
  `=SUM(ANCESTOR(${MEETING})[${TOTAL}])`,
  `=${INVOICE}[@${PRICE}]`,
  `=THIS[@${PRICE}]`,
  `=ANCESTOR(1+1)[@${PRICE}]`,
  `=ANCESTOR(1 + 1)[@${PRICE}]`,
]

describe('formulaFieldRefs', () => {
  it('finds the references of this node, each whole', () => {
    expect(refs(`=[@${PRICE}]*[@${QTY}]`)).toEqual([
      [`[@${PRICE}]`, 'this'],
      [`[@${QTY}]`, 'this'],
    ])
    const [first] = formulaFieldRefs(`=[@${PRICE}]`, 1, DOT)
    expect(first).toEqual({ from: 1, to: 4 + PRICE.length, of: 'this', own: true, owner: null, open: [1, 3], field: [3, 3 + PRICE.length] })
  })

  it('finds a list, a word and THIS as owners', () => {
    expect(refs(`=SUM(${INVOICE}[${TOTAL}])`)).toEqual([[`${INVOICE}[${TOTAL}]`, 'list']])
    expect(refs(`=SUM(CHILDREN[${TOTAL}])`)).toEqual([[`CHILDREN[${TOTAL}]`, 'children']])
    expect(refs(`=SUM(children[${TOTAL}])`)).toEqual([[`children[${TOTAL}]`, 'children']])
    expect(refs(`=ABOVE[${TOTAL}]`)).toEqual([[`ABOVE[${TOTAL}]`, 'above']])
    expect(refs(`=THIS[${PRICE}]`)).toEqual([[`THIS[${PRICE}]`, 'this']])
    const [list] = formulaFieldRefs(`=${INVOICE}[${TOTAL}]`, 1, DOT)
    expect(list?.owner).toEqual([1, 1 + INVOICE.length])
    const [word] = formulaFieldRefs(`=THIS[${PRICE}]`, 1, DOT)
    expect(word?.owner).toEqual([1, 5])
    expect(word?.open).toEqual([5, 6])
  })

  it('finds PARENT and ANCESTOR as owners, and `[@` after one node as its own (#1576)', () => {
    const own = (text: string) => formulaFieldRefs(text, 1, DOT).map((r) => [text.slice(r.from, r.to), r.of, r.own])
    expect(own(`=PARENT[@${PRICE}]`)).toEqual([[`PARENT[@${PRICE}]`, 'parent', true]])
    expect(own(`=SUM(parent[${TOTAL}])`)).toEqual([[`parent[${TOTAL}]`, 'parent', false]])
    expect(own(`=ANCESTOR(2)[@${PRICE}]`)).toEqual([[`ANCESTOR(2)[@${PRICE}]`, 'ancestor', true]])
    expect(own(`=ANCESTOR(${MEETING})[@${DATE}]+7`)).toEqual([[`ANCESTOR(${MEETING})[@${DATE}]`, 'ancestor', true]])
    expect(own(`=${INVOICE}[@${PRICE}]`)).toEqual([[`${INVOICE}[@${PRICE}]`, 'list', true]])
    expect(own(`=THIS[@${PRICE}]`)).toEqual([[`THIS[@${PRICE}]`, 'this', true]])
    expect(own(`=THIS[${PRICE}]`)).toEqual([[`THIS[${PRICE}]`, 'this', true]])
    // A count worked out, spaced too, as the parser reads it.
    expect(own(`=ANCESTOR(1 + 1)[@${PRICE}]`)).toEqual([[`ANCESTOR(1 + 1)[@${PRICE}]`, 'ancestor', true]])
    // After another call, none: no chip says THIS where the formula reads something else.
    expect(own(`=SUM(2)[@${PRICE}]`)).toEqual([])
    const [ancestor] = formulaFieldRefs(`=ANCESTOR(2)[@${PRICE}]`, 1, DOT)
    expect(ancestor?.owner).toEqual([1, 12])
  })

  it('finds no reference where the tokens do not touch, a string holds them, or no link names the property', () => {
    for (const text of [
      `=[${PRICE}]`,
      `="[@${PRICE}]"`,
      `=[@ ${PRICE}]`,
      `=[@${PRICE} ]`,
      `=xCHILDREN[${TOTAL}]`,
      `=SUM(${INVOICE} [${TOTAL}])`,
      '=[@Unit price]',
      `=[@${PRICE}`,
    ]) {
      expect(refs(text), text).toEqual([])
    }
  })

  it('finds none after a call or a name LET binds, where the property is read on what that gives (FX6)', () => {
    const drawn = (text: string) => formulaFieldRefs(text, 1, DOT).map((r) => [text.slice(r.from, r.to), r.of])
    for (const text of [
      `=FILTER(CHILDREN; CHILDREN>1)[${TOTAL}]`,
      `=FILTER(CHILDREN; CHILDREN>1)[@${TOTAL}]`,
      `=LET(r; CHILDREN; SUM(r[${TOTAL}]))`,
      `=LET(n; ${INVOICE}; n[@${PRICE}])`,
    ]) {
      expect(parsedFields(text), text).toHaveLength(1)
      expect(drawn(text), text).toEqual([])
    }
    // SIBLINGS and ANCESTORS, and a property named alone for REFS, draw as text too.
    for (const text of [`=SUM(SIBLINGS[${TOTAL}])`, `=ANCESTORS[${TOTAL}]`, `=COUNT(REFS(THIS; [${TOTAL}]))`]) {
      expect(parseFormula(text, DOT)?.error, text).toBeNull()
      expect(drawn(text), text).toEqual([])
    }
    expect(drawn(`=SUM(REFS(${INVOICE}; [${TOTAL}])[${TOTAL}])+[@${PRICE}]`)).toEqual([[`[@${PRICE}]`, 'this']])
    // A reference inside one still draws.
    expect(drawn(`=LET(r; CHILDREN[${TOTAL}]; SUM(r)+[@${PRICE}])`)).toEqual([
      [`CHILDREN[${TOTAL}]`, 'children'],
      [`[@${PRICE}]`, 'this'],
    ])
    expect(drawn(`=FILTER(${INVOICE}; ${INVOICE}[${TOTAL}]>1)`)).toEqual([[`${INVOICE}[${TOTAL}]`, 'list']])
  })

  it('finds the complete references of a text that does not parse', () => {
    expect(refs(`=[@${PRICE}]*(`)).toEqual([[`[@${PRICE}]`, 'this']])
    expect(refs(`=[@${PRICE}]*"open`)).toEqual([[`[@${PRICE}]`, 'this']])
  })

  it('agrees with the parser on every sample that parses, the spaced forms aside', () => {
    let parsed = 0
    for (const text of SAMPLES) {
      const fields = parsedFields(text)
      if (fields === null) continue
      parsed++
      const spaced = text.includes('[@ ') || text.includes(' ]') || text.includes('] [')
      const scanned = formulaFieldRefs(text, text.indexOf('=') + 1, DOT).map((r): [number, number] => [r.from, r.to])
      // The parser reads a property with a space inside or before its brackets; no pick writes that form, so it draws as text.
      expect(scanned, text).toEqual(spaced ? [] : fields)
    }
    expect(parsed).toBeGreaterThanOrEqual(9)
  })
})

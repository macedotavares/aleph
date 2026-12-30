import { describe, expect, it } from 'vitest'
import { ZWSP } from '../org-code.js'
import { formatOrgLink } from '../org-label.js'
import { splitFormula } from './parse.js'
import { equalsMakesFormula, nameMakesFormula, typedFormula, typedWhole } from './typed.js'

// docs/plans/formula-typed-name.md 2.2: the lines a typed `=` makes a formula of, with the name each gives.
const CONVERTS: ReadonlyArray<readonly [string, string]> = [
  ['Isto=', 'Isto'],
  ['Isto =', 'Isto'],
  ['Rent 2024 =', 'Rent 2024'],
  ['Monthly rent =', 'Monthly rent'],
  ['Taxa de IVA=', 'Taxa de IVA'],
  ['Preço=', 'Preço'],
  ['Q1=', 'Q1'],
  ['Ana’s share=', 'Ana’s share'],
  ["Ana's share=", "Ana's share"],
  ['Year-end=', 'Year-end'],
  ['x=', 'x'],
  ['E=', 'E'],
]

// The lines that stay text as their `=` is typed.
const STAYS_TEXT: readonly string[] = [
  '2+2=',
  '1=',
  'x-1=',
  'Note: x=',
  'Hello, world=',
  'Total.=',
  'https://example.com/?q=',
  '?q=',
  'tax_rate=',
  'x^2=',
  'a/b=',
  '*bold*=',
  '`code`=',
  '{=1}=',
  '#tag=',
  '@x=',
  'Isto (rent)=',
  `${formatOrgLink('a', 'Rent')}=`,
  `Share of ${formatOrgLink('a', 'Rent')}=`,
  'Isto==',
  'a=b=',
  ' Isto=',
  'Isto',
  '',
  'Rent=800',
]

describe('typedFormula', () => {
  it('gives the name before a typed =, and { name: null } for = alone', () => {
    for (const [text, name] of CONVERTS) expect(typedFormula(text), text).toEqual({ name })
    expect(typedFormula('=')).toEqual({ name: null })
  })

  it('leaves a line text when what comes before its = is no name', () => {
    for (const text of STAYS_TEXT) expect(typedFormula(text), text).toBeNull()
  })

  it('gives the name splitFormula reads from the same text', () => {
    for (const [text] of CONVERTS) expect(typedFormula(text)?.name, text).toBe(splitFormula(text)?.name)
  })

  it('reads through a zero-width space, and takes a no-break space between words', () => {
    expect(typedFormula(`${ZWSP}Rent=`)).toEqual({ name: 'Rent' })
    expect(typedFormula(`${ZWSP}=`)).toEqual({ name: null })
    expect(typedFormula('Monthly rent=')).toEqual({ name: 'Monthly rent' })
    expect(typedFormula('Monthly rent =')).toEqual({ name: 'Monthly rent' })
  })

  it('answers a long line made to backtrack quickly', () => {
    const line = 'a '.repeat(5000) + '!='
    const start = performance.now()
    expect(typedFormula(line)).toBeNull()
    expect(performance.now() - start).toBeLessThan(50)
  })
})

describe('typedWhole', () => {
  it('reads a whole text by its first =, as typing it does', () => {
    expect(typedWhole('=SUM(ABOVE)')).toEqual({ name: null })
    expect(typedWhole('Total =SUM(ABOVE)')).toEqual({ name: 'Total' })
    expect(typedWhole('Paid =IF(1=1;2;3)')).toEqual({ name: 'Paid' })
    expect(typedWhole(`=${formatOrgLink('a', 'Rent')}*2`)).toEqual({ name: null })
  })

  it('leaves text what typing leaves text', () => {
    for (const text of [
      '',
      'Bread',
      '2+2=4',
      'Note: x=1',
      '~=SUM(ABOVE)~',
      'We have {=1+1} left',
      'https://example.com/?q=1',
      `${formatOrgLink('a', 'Rent')}=800`,
    ]) {
      expect(typedWhole(text), text).toBeNull()
    }
  })
})

const plain = { plainTreeRow: true, underDefinition: false, formulaValue: false, kind: null, isTask: false }

describe('equalsMakesFormula', () => {
  it('a plain row of the tree takes = (FX2)', () => {
    expect(equalsMakesFormula(plain)).toBe(true)
    expect(equalsMakesFormula({ ...plain, isTask: true })).toBe(false)
    expect(equalsMakesFormula({ ...plain, plainTreeRow: false })).toBe(false)
  })

  it('a row right under a definition takes none: Set by · Formula makes its formula (FX4 2.5)', () => {
    expect(equalsMakesFormula({ ...plain, underDefinition: true })).toBe(false)
  })

  it('a plain value of a property that takes formulas takes = (FX4 2.7)', () => {
    const value = { plainTreeRow: false, underDefinition: false, formulaValue: true, kind: null, isTask: false }
    expect(equalsMakesFormula(value)).toBe(true)
    // A value of another kind (a search node, a formula already) takes none.
    expect(equalsMakesFormula({ ...value, kind: 'search' })).toBe(false)
    expect(equalsMakesFormula({ ...value, kind: 'formula' })).toBe(false)
    // A value of a property that takes none (a Date, fixed options).
    expect(equalsMakesFormula({ ...value, formulaValue: false })).toBe(false)
  })
})

describe('nameMakesFormula', () => {
  const row = { plainTreeRow: true, underDefinition: false, isTask: false }

  it('a plain row of the tree takes a name before = (backlog #1511)', () => {
    expect(nameMakesFormula(row)).toBe(true)
  })

  it('a task, a row under a definition and a property’s value take none', () => {
    expect(nameMakesFormula({ ...row, isTask: true })).toBe(false)
    expect(nameMakesFormula({ ...row, underDefinition: true })).toBe(false)
    expect(nameMakesFormula({ ...row, plainTreeRow: false })).toBe(false)
  })
})

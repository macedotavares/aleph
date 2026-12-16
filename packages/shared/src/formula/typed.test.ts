import { describe, expect, it } from 'vitest'
import { ZWSP } from '../org-code.js'
import { formatOrgLink } from '../org-label.js'
import { splitFormula } from './parse.js'
import { typedFormula } from './typed.js'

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

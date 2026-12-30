import { describe, expect, it } from 'vitest'
import { formatOrgLink } from '@aleph/shared'
import { formulaTypedBy, unmakesFormula } from './formula-text.js'

describe('formulaTypedBy', () => {
  const typed = { inputType: 'insertText', data: '=', isComposing: false }
  const at = (visible: string, caret = visible.length, canonical = visible) => ({ visible, caret, canonical: () => canonical })

  it('a name and = typed at the end make a formula of the text as typed', () => {
    expect(formulaTypedBy(typed, at('Isto='), true)).toBe('Isto=')
    expect(formulaTypedBy(typed, at('Monthly rent ='), true)).toBe('Monthly rent =')
  })

  it('a = typed into a line already holding its value makes a formula of the whole text', () => {
    expect(formulaTypedBy(typed, at('Isto=20', 5), true)).toBe('Isto=20')
    expect(formulaTypedBy(typed, at('Monthly rent =800', 14), true)).toBe('Monthly rent =800')
    expect(formulaTypedBy(typed, at('=20', 1), false)).toBe('=20')
    expect(formulaTypedBy(typed, at('2+2=4', 4), true)).toBeNull()
    expect(formulaTypedBy(typed, at('a=b=', 4), true)).toBeNull()
    expect(formulaTypedBy(typed, at('Isto=20', 5), false)).toBeNull()
  })

  it('a paste, a composition and a typed key that is no = make none', () => {
    expect(formulaTypedBy({ ...typed, inputType: 'insertFromPaste' }, at('Isto='), true)).toBeNull()
    expect(formulaTypedBy({ ...typed, isComposing: true }, at('Isto='), true)).toBeNull()
    expect(formulaTypedBy({ ...typed, data: 'a' }, at('Isto='), true)).toBeNull()
  })

  it('a name makes none where names are off, and = alone still does', () => {
    expect(formulaTypedBy(typed, at('Isto='), false)).toBeNull()
    expect(formulaTypedBy(typed, at('='), false)).toBe('=')
  })

  it('a text holding a link makes none', () => {
    expect(formulaTypedBy(typed, at('Rent=', 5, `${formatOrgLink('a', 'Rent')}=`), true)).toBeNull()
  })
})

describe('unmakesFormula', () => {
  it('Backspace after the = of = alone, or of a name and =, unmakes it', () => {
    expect(unmakesFormula('=', '=', 1)).toBe(true)
    expect(unmakesFormula('Rate=', 'Rate=', 5)).toBe(true)
  })

  it('a formula with a body, the caret mid-text, or a text with markup is left alone', () => {
    expect(unmakesFormula('Rate=8', 'Rate=8', 6)).toBe(false)
    expect(unmakesFormula('Rate=', 'Rate=', 2)).toBe(false)
    expect(unmakesFormula(`${formatOrgLink('a', 'Rate')}=`, 'Rate=', 5)).toBe(false)
  })
})

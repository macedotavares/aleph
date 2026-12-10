import { describe, expect, it } from 'vitest'
import { equalsMakesFormula } from './formula-text.js'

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

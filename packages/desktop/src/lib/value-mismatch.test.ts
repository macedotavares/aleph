import { describe, expect, it } from 'vitest'
import { typeMismatchLabel } from './value-mismatch.js'

describe('typeMismatchLabel', () => {
  it('flags a value its type does not read, and nothing else', () => {
    expect(typeMismatchLabel('number', 'twelve', null)).toBe('Not a number')
    expect(typeMismatchLabel('number', ' 12.5 ', null)).toBeNull()
    expect(typeMismatchLabel('number', '   ', null)).toBeNull()
    expect(typeMismatchLabel('boolean', 'maybe', null)).toBe('Not true or false')
    expect(typeMismatchLabel('boolean', 'true', null)).toBeNull()
    expect(typeMismatchLabel('free', 'anything', null)).toBeNull()
    expect(typeMismatchLabel('date', 'anything', null)).toBeNull()
    expect(typeMismatchLabel(undefined, 'twelve', null)).toBeNull()
  })

  it('takes no chip on a formula value: its text is its formula (FX4)', () => {
    expect(typeMismatchLabel('number', '=[@Price]*2', 'formula')).toBeNull()
    // The same text on a plain value is flagged.
    expect(typeMismatchLabel('number', '=[@Price]*2', null)).toBe('Not a number')
  })
})

import { describe, expect, it } from 'vitest'
import { placeholders, quoteIdent } from './sql.js'

describe('placeholders', () => {
  it('prints the list of ? the hand-written join printed', () => {
    for (const n of [0, 1, 2, 7]) {
      expect(placeholders(n)).toBe(Array.from({ length: n }, () => '?').join(', '))
      expect(placeholders(n, ',')).toBe(Array.from({ length: n }, () => '?').join(','))
    }
    expect(placeholders(3)).toBe('?, ?, ?')
  })

  it('refuses a count that is not a whole number of at least 0', () => {
    for (const n of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => placeholders(n)).toThrow('placeholders needs a whole number')
  })
})

describe('quoteIdent', () => {
  it('passes a plain identifier through', () => {
    for (const name of ['blocks', 'block_id', '_x', 'T1', 'temp.org_changes', 'main.blocks']) expect(quoteIdent(name)).toBe(name)
  })

  it('refuses anything that could carry SQL', () => {
    for (const name of ['', '1a', 'a b', 'a;DROP TABLE x', "a'", 'a.b.c', '.a', 'a.', 'a-b', 'a\n'])
      expect(() => quoteIdent(name)).toThrow('quoteIdent needs a plain identifier')
  })
})

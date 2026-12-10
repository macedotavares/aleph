// The rows a formula asks their blocks for (FX4 step 7): read in windows
// that grow, one window held, and only the rows whose blocks hold a value.

import { describe, expect, it } from 'vitest'
import { RowsAsked } from './formula-rows-asked.js'

/** Rows asked over `length` rows, those of `asking` read from their blocks; each read's rows are kept in `reads`. */
function asked(length: number, asking: (i: number) => boolean = () => true) {
  const reads: number[][] = []
  const rows = new RowsAsked<string>(length, asking, (named) => {
    reads.push([...named])
    return named.map((i) => `row ${String(i)}`)
  })
  return { rows, reads }
}

describe('the rows a formula asks their blocks for', () => {
  it('are read in order in windows of 16, 64, 256 and 512 rows, a statement each', () => {
    const { rows, reads } = asked(2000)
    for (let i = 0; i < 2000; i++) expect(rows.at(i)).toBe(`row ${String(i)}`)
    expect(reads.map((read) => read.length)).toEqual([16, 64, 256, 512, 512, 512, 128])
    expect(reads[1]?.[0]).toBe(16)
    expect(reads.at(-1)?.at(-1)).toBe(1999)
  })

  it('read with a row the rows after it that ask, and no other', () => {
    const { rows, reads } = asked(100, (i) => i % 10 === 0)
    expect(rows.at(20)).toBe('row 20')
    expect(reads).toEqual([[20, 30, 40, 50, 60, 70, 80, 90]])
    // A row of the window is held; one before it is read, with those after it.
    expect(rows.at(50)).toBe('row 50')
    expect(reads).toHaveLength(1)
    expect(rows.at(0)).toBe('row 0')
    expect(reads[1]).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90])
  })

  it('hold one window: a row of the one before is read again', () => {
    const { rows, reads } = asked(40)
    rows.at(0)
    rows.at(16)
    expect(reads).toHaveLength(2)
    rows.at(3)
    expect(reads).toHaveLength(3)
    expect(reads[2]?.[0]).toBe(3)
  })

  it('give nothing for a row its read gave nothing for', () => {
    const rows = new RowsAsked<string>(
      3,
      () => true,
      (named) => named.map((i) => (i === 1 ? undefined : 'held')),
    )
    expect([rows.at(0), rows.at(1), rows.at(2)]).toEqual(['held', undefined, 'held'])
  })
})

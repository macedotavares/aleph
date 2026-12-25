// The code readers take time in proportion to the text (#2024):
// each shape here once sent one of them over the rest of the text again from
// every place, so eight times the text took sixty-four times as long. Held by
// the ratio of the two times, which a slow or loaded machine leaves as it is.

import { describe, expect, it } from 'vitest'
import { findCodeSpans, readInline } from './org-code.js'
import { present } from './present.js'

const SHORT = 32 * 1024
const LONG = 8 * SHORT
/** Time in proportion to the length gives 8, its square 64. */
const MOST = 20

const repeated = (unit: string) => (length: number) => unit.repeat(Math.ceil(length / unit.length))

/** A name for the shape, the text of it at a length, and what was slow on it. */
const SHAPES: ReadonlyArray<readonly [string, (length: number) => string, (text: string) => unknown]> = [
  ['code never closed', repeated(' ~a'), readInline],
  ['verbatim never closed', repeated(' =a'), findCodeSpans],
  ['links, then code never closed', repeated('[[id:a][b]] ~a '), readInline],
]

/** The middle of five runs' times, after one that warms the code up. */
function timed(read: (text: string) => unknown, text: string): number {
  read(text)
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now()
    read(text)
    return performance.now() - start
  }).sort((a, b) => a - b)
  return present(times[2])
}

describe('the code readers take time in proportion to the text (#2024)', () => {
  // A square at these lengths takes seconds a run, and six runs are made.
  it.each(SHAPES)('%s', { timeout: 120_000 }, (_name, make, read) => {
    const short = timed(read, make(SHORT))
    const long = timed(read, make(LONG))
    expect(long / short).toBeLessThan(MOST)
  })
})

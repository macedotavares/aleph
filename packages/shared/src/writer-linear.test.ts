// The writer takes time in proportion to the text (#2024):
// each shape here once sent it over the rest of the text again from
// every place, so eight times the text took sixty-four times as long. Held by
// the ratio of the two times, which a slow or loaded machine leaves as it is.

import { describe, expect, it } from 'vitest'
import { textToContent, writeInline } from './org-inline.js'
import { escapeLinkTarget } from './org-web-link.js'
import { present } from './present.js'

const SHORT = 32 * 1024
const LONG = 8 * SHORT
/** Time in proportion to the length gives 8, its square 64. */
const MOST = 20

const repeated = (unit: string) => (length: number) => unit.repeat(Math.ceil(length / unit.length))
const typed = (text: string) => textToContent(text, { decimalMark: '.', separator: ',' })

/** A name for the shape, the text of it at a length, and what was slow on it. */
const SHAPES: ReadonlyArray<readonly [string, (length: number) => string, (text: string) => unknown]> = [
  ['a formula never closed, typed', repeated('{='), typed],
  ['code spans, typed', repeated('`a` '), typed],
  ['emphasis spans, typed', repeated('*a* '), typed],
  ['code holding markers that would close it', (length) => `\`${repeated('a~')(length)}[\``, typed],
  ['code holding a run of its marker', (length) => `\`a${repeated('~')(length)} \``, typed],
  ['bold code holding stars that would close it', repeated('a*-'), (text) => writeInline([{ kind: 'code', text, mark: '~', em: ['bold'] }])],
  ['spaces in code before a letter', (length) => `a${' '.repeat(length)}x`, (text) => writeInline([{ kind: 'code', text, mark: '~' }])],
  ['a formula never closed, after a quote', repeated('{"='), typed],
  ['formulas in a row, typed', repeated('{=1} '), typed],
  ['formulas, then verbatim never closed', repeated('{=1} =a '), typed],
  ['code holding formulas, typed', repeated('{=1} `{=a}` '), typed],
  ['formulas held as text', repeated('{=a} '), (text) => writeInline([{ kind: 'text', text }])],
  ['backslashes in a web address', (length) => `${'\\'.repeat(length)}a`, escapeLinkTarget],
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

describe('the writer takes time in proportion to the text (#2024)', () => {
  // A square at these lengths takes seconds a run, and six runs are made.
  it.each(SHAPES)('%s', { timeout: 120_000 }, (_name, make, read) => {
    const short = timed(read, make(SHORT))
    const long = timed(read, make(LONG))
    expect(long / short).toBeLessThan(MOST)
  })
})

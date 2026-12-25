// `textHtml` takes time in proportion to the text (#2024): each web link's label
// that opens another once sent it over the rest of the text again. Held by the
// ratio of the two times, which a slow or loaded machine leaves as it is.

import { present } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { textHtml } from './rows-clipboard.js'

/** 32 KiB and 256 KiB: time in proportion to the length gives 8, its square 64. */
const unit = '[[http://a]['
const SHORT = unit.repeat(Math.ceil((32 * 1024) / unit.length))
const LONG = SHORT.repeat(8)

/** The middle of five runs' times, after one that warms the reader up. */
function timed(text: string): number {
  textHtml(text)
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now()
    textHtml(text)
    return performance.now() - start
  }).sort((a, b) => a - b)
  return present(times[2])
}

describe('textHtml takes time in proportion to the text (#2024)', () => {
  it("reads web links' labels never closed", () => {
    expect(timed(LONG) / timed(SHORT)).toBeLessThan(20)
  })
})

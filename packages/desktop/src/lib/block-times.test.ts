import { describe, expect, it } from 'vitest'
import { blockTimesTitle } from './block-times.js'

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const NOW = new Date(2026, 9, 10, 12, 0)

describe('blockTimesTitle', () => {
  it('names when the block was made and last edited, the year on Edited only when it is not this one', () => {
    expect(blockTimesTitle(at(2026, 10, 3, 9, 15), at(2026, 10, 8, 14, 3), NOW)).toBe('Created 3 Oct 2026 · Edited 8 Oct, 14:03')
    expect(blockTimesTitle(at(2024, 5, 1, 9, 15), at(2025, 12, 31, 23, 59), NOW)).toBe('Created 1 May 2024 · Edited 31 Dec 2025, 23:59')
  })

  it('names the making alone, with its time, while the block has not been edited since', () => {
    expect(blockTimesTitle(at(2026, 10, 3, 9, 15), at(2026, 10, 3, 9, 15), NOW)).toBe('Created 3 Oct 2026, 09:15')
    expect(blockTimesTitle(at(2026, 10, 3, 9, 15), at(2026, 10, 3, 9, 15) + 20_000, NOW)).toBe('Created 3 Oct 2026, 09:15')
    expect(blockTimesTitle(at(2026, 10, 3, 9, 15), 0, NOW)).toBe('Created 3 Oct 2026, 09:15')
  })

  it('says nothing for a block with no times', () => {
    expect(blockTimesTitle(0, 0, NOW)).toBeUndefined()
  })
})

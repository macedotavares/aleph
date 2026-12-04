// The wait a date-bound e2e spec takes before it reads its day
// (`away-from-midnight.ts`): none in the day's middle, and past midnight when
// less than the margin is left.
import { describe, expect, it } from 'vitest'
import { MIDNIGHT_MARGIN_MS, waitBeforeMidnight } from './away-from-midnight.js'

describe('the wait before midnight', () => {
  it('is none at noon', () => {
    expect(waitBeforeMidnight(new Date(2026, 11, 4, 12, 0, 0))).toBe(0)
  })

  it('is none when exactly the margin is left', () => {
    const now = new Date(2026, 11, 4, 23, 56, 0)
    expect(waitBeforeMidnight(now)).toBe(0)
  })

  it('runs to five seconds past midnight when less than the margin is left', () => {
    const now = new Date(2026, 11, 4, 23, 58, 0)
    const wait = waitBeforeMidnight(now)
    expect(wait).toBe(2 * 60_000 + 5_000)
    const after = new Date(now.getTime() + wait)
    expect(after.getDate()).toBe(5)
    expect(after.getHours()).toBe(0)
  })

  it('crosses a month end and a year end the same way', () => {
    const now = new Date(2026, 11, 31, 23, 59, 30)
    const after = new Date(now.getTime() + waitBeforeMidnight(now))
    expect([after.getFullYear(), after.getMonth(), after.getDate()]).toEqual([2027, 0, 1])
  })

  it('leaves the minutes after midnight alone: the day has just started', () => {
    expect(waitBeforeMidnight(new Date(2026, 11, 5, 0, 0, 10))).toBe(0)
  })

  it('names a margin longer than the longest spec', () => {
    expect(MIDNIGHT_MARGIN_MS).toBeGreaterThanOrEqual(180_000)
  })
})

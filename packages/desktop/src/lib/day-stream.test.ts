import { describe, expect, it } from 'vitest'
import {
  GROW_DAYS,
  addDays,
  dateAt,
  daysBetween,
  indexOfDate,
  initialRange,
  isoOf,
  rangeCount,
  rangeGrownDown,
  rangeHolding,
} from './day-stream.js'

describe('the continuous calendar’s dates', () => {
  it('counts days across a change of the clocks and a leap day', () => {
    // Lisbon's clocks go back on 2026-10-25; 2028 is a leap year.
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365)
    expect(daysBetween('2027-01-01', '2026-01-01')).toBe(-365)
  })

  it('reads a local date as the user’s clock shows it', () => {
    expect(isoOf(new Date(2026, 9, 16, 23, 59))).toBe('2026-10-16')
    expect(isoOf(new Date(987, 0, 2))).toBe('0987-01-02')
  })

  it('spans a year past the newest and the oldest of today and the days', () => {
    const range = initialRange('2026-10-16', ['2026-09-01', '2027-01-10', '2025-03-03'])
    expect(range).toEqual({ top: '2028-01-10', bottom: '2024-03-03' })
    // With no days, today in the middle.
    expect(initialRange('2026-10-16', [])).toEqual({ top: '2027-10-16', bottom: '2025-10-16' })
  })

  it('puts the newest date at index 0, and finds a date’s index', () => {
    const range = { top: '2026-10-20', bottom: '2026-10-01' }
    expect(rangeCount(range)).toBe(20)
    expect(dateAt(range, 0)).toBe('2026-10-20')
    expect(dateAt(range, 4)).toBe('2026-10-16')
    expect(indexOfDate(range, '2026-10-16')).toBe(4)
    expect(indexOfDate(range, '2026-10-01')).toBe(19)
  })

  it('grows to hold a picked date, and into the past as the view nears the end', () => {
    const range = { top: '2026-10-20', bottom: '2026-10-01' }
    expect(rangeHolding(range, '2026-10-10')).toBe(range)
    expect(rangeHolding(range, '2027-03-01').top).toBe('2027-03-31')
    expect(rangeHolding(range, '2026-01-01').bottom).toBe(addDays('2026-01-01', -GROW_DAYS))
    const long = { top: '2026-10-20', bottom: '2024-10-20' }
    expect(rangeGrownDown(long, 10)).toBe(long)
    expect(rangeGrownDown(long, rangeCount(long) - 5).bottom).toBe(addDays('2024-10-20', -GROW_DAYS))
  })
})

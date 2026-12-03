import { describe, expect, it, vi } from 'vitest'
import {
  FUTURE_DAYS,
  GROW_DAYS,
  addDays,
  aheadLabel,
  dateAt,
  dayList,
  daysBetween,
  entryDate,
  entryIndex,
  initialRange,
  isoOf,
  listCount,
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
    // Just after midnight east of UTC, where UTC's date is still the day before, checked first: at or east of UTC
    // before midnight, the Mac in Lisbon and the cloud's UTC among them, the two dates agreed and a read of UTC's
    // passed (RA4, docs/test-audit.md).
    vi.stubEnv('TZ', 'Asia/Kathmandu')
    try {
      const justAfter = new Date(2026, 9, 17, 0, 30)
      expect({ local: justAfter.getDate(), utc: justAfter.getUTCDate() }).toEqual({ local: 17, utc: 16 })
      expect(isoOf(justAfter)).toBe('2026-10-17')
      expect(isoOf(new Date(2026, 9, 16, 23, 59))).toBe('2026-10-16')
      expect(isoOf(new Date(987, 0, 2))).toBe('0987-01-02')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('runs every date from a week ahead to a year before the oldest day', () => {
    const range = initialRange('2026-10-16', ['2026-09-01', '2027-01-10', '2025-03-03'])
    expect(range).toEqual({ top: addDays('2026-10-16', FUTURE_DAYS), bottom: '2024-03-03' })
    expect(range.top).toBe('2026-10-23')
    // With no days, a year before today.
    expect(initialRange('2026-10-16', []).bottom).toBe('2025-10-16')
  })

  it('lists the days past the week that exist above every date of the range, newest first', () => {
    const range = { top: '2026-10-20', bottom: '2026-10-01' }
    const list = dayList(range, ['2026-10-05', '2026-11-11', '2027-01-02', '2026-11-11', '2026-10-20'])
    expect(list.far).toEqual(['2027-01-02', '2026-11-11'])
    expect(rangeCount(range)).toBe(20)
    expect(listCount(list)).toBe(22)
    expect(entryDate(list, 0)).toBe('2027-01-02')
    expect(entryDate(list, 1)).toBe('2026-11-11')
    expect(entryDate(list, 2)).toBe('2026-10-20')
    expect(entryDate(list, 6)).toBe('2026-10-16')
    expect(dateAt(range, 4)).toBe('2026-10-16')
    expect(entryIndex(list, '2026-11-11')).toBe(1)
    expect(entryIndex(list, '2026-10-16')).toBe(6)
    expect(entryIndex(list, '2026-10-01')).toBe(21)
    // Between the range and a day ahead, and past either end: no entry.
    expect(entryIndex(list, '2026-10-25')).toBeNull()
    expect(entryIndex(list, '2026-09-30')).toBeNull()
  })

  it('grows up by a step past its top, and into the past, never to a date the picker names ahead', () => {
    const range = { top: '2026-10-20', bottom: '2026-10-01' }
    expect(rangeHolding(range, '2026-10-10')).toBe(range)
    expect(rangeHolding(range, '2026-10-21').top).toBe('2026-10-21')
    expect(rangeHolding(range, '2026-01-01').bottom).toBe(addDays('2026-01-01', -GROW_DAYS))
    const long = { top: '2026-10-20', bottom: '2024-10-20' }
    expect(rangeGrownDown(long, 10)).toBe(long)
    expect(rangeGrownDown(long, rangeCount(long) - 5).bottom).toBe(addDays('2024-10-20', -GROW_DAYS))
  })

  it('says how far ahead a day is', () => {
    expect(aheadLabel('2026-10-16', '2026-10-17')).toBe('Tomorrow')
    // Eight to ten days out round to one week.
    expect(aheadLabel('2026-10-16', '2026-10-24')).toBe('In a week')
    expect(aheadLabel('2026-10-16', '2026-10-26')).toBe('In a week')
    expect(aheadLabel('2026-10-16', '2026-10-31')).toBe('In 2 weeks')
    expect(aheadLabel('2026-10-16', '2026-11-11')).toBe('In 4 weeks')
    expect(aheadLabel('2026-10-16', '2026-12-20')).toBe('In 2 months')
    expect(aheadLabel('2026-10-16', '2026-11-20')).toBe('In 5 weeks')
    expect(aheadLabel('2026-10-16', '2027-10-20')).toBe('In a year')
  })
})

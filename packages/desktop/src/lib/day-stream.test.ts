import { describe, expect, it, vi } from 'vitest'
import { addDays, aheadLabel, dateRangeLabel, dayIndex, dayList, daysBetween, entryDate, entryHolding, foldLabel, isoOf, isoOfParts } from './day-stream.js'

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

  it('builds the list from a week ahead down, nothing but the dates when no day exists', () => {
    const list = dayList('2026-10-16', [], new Set())
    expect(list.entries).toHaveLength(16)
    expect(list.entries[0]).toEqual({ kind: 'date', iso: '2026-10-23', ahead: false })
    expect(list.entries[14]).toEqual({ kind: 'date', iso: '2026-10-09', ahead: false })
    expect(list.entries[15]).toEqual({ kind: 'end' })
    expect(dayIndex(list, '2026-10-16')).toBe(7)
    expect(list.folds).toEqual([])
  })

  it('folds a run of empty dates before the week back, and ends at the oldest day', () => {
    const list = dayList('2026-10-16', ['2026-10-01', '2026-09-30', '2026-09-20', '2026-09-18'], new Set())
    expect(list.entries).toHaveLength(23)
    expect(list.entries[15]).toEqual({ kind: 'fold', newest: '2026-10-08', oldest: '2026-10-02', count: 7 })
    expect(entryDate(list, 16)).toBe('2026-10-01')
    expect(entryDate(list, 17)).toBe('2026-09-30')
    expect(list.entries[18]).toEqual({ kind: 'fold', newest: '2026-09-29', oldest: '2026-09-21', count: 9 })
    expect(list.entries.slice(19, 22).map((e) => (e.kind === 'date' ? e.iso : e.kind))).toEqual(['2026-09-20', '2026-09-19', '2026-09-18'])
    expect(list.entries[22]).toEqual({ kind: 'end' })
    expect(list.folds).toEqual([15, 18])
    expect(entryHolding(list, '2026-10-05')).toBe(15)
    expect(entryHolding(list, '2026-09-25')).toBe(18)
    expect(entryHolding(list, '2026-09-19')).toBe(20)
    expect(entryHolding(list, '2026-09-17')).toBeNull()
    expect(entryHolding(list, '2026-10-17')).toBe(dayIndex(list, '2026-10-17'))
    expect(dayIndex(list, '2026-10-05')).toBeNull()
    expect(entryDate(list, 15)).toBe('2026-10-08')
    expect(entryDate(list, 22)).toBe('2026-09-18')
  })

  it('starts folding at three empty dates', () => {
    const two = dayList('2026-10-16', ['2026-10-06'], new Set())
    expect(two.entries.slice(15).map((e) => (e.kind === 'date' ? e.iso : e.kind))).toEqual(['2026-10-08', '2026-10-07', '2026-10-06', 'end'])
    const three = dayList('2026-10-16', ['2026-10-05'], new Set())
    expect(three.entries[15]).toEqual({ kind: 'fold', newest: '2026-10-08', oldest: '2026-10-06', count: 3 })
    expect(three.entries).toHaveLength(18)
  })

  it('lists the days past the week ahead that exist above every date of the week, once each', () => {
    const list = dayList('2026-10-16', ['2026-12-25', '2026-11-11', '2026-11-11', '2026-10-20'], new Set())
    expect(list.entries.slice(0, 2)).toEqual([
      { kind: 'date', iso: '2026-12-25', ahead: true },
      { kind: 'date', iso: '2026-11-11', ahead: true },
    ])
    expect(list.entries.filter((e) => e.kind === 'date' && e.iso === '2026-10-20')).toHaveLength(1)
    expect(entryDate(list, 2)).toBe('2026-10-23')
    expect(entryDate(list, 16)).toBe('2026-10-09')
    expect(list.entries[17]).toEqual({ kind: 'end' })
    expect(list.entries.filter((e) => e.kind === 'date' && e.ahead)).toHaveLength(2)
  })

  it('splits a fold around a date revealed in it, and lists a revealed date ahead', () => {
    const among = dayList('2026-10-16', ['2026-10-01'], new Set(['2026-10-05']))
    expect(among.entries.slice(15).map((e) => (e.kind === 'date' ? e.iso : e.kind === 'fold' ? `fold ${e.count}` : e.kind))).toEqual([
      'fold 3',
      '2026-10-05',
      'fold 3',
      '2026-10-01',
      'end',
    ])
    const below = dayList('2026-10-16', ['2026-10-01'], new Set(['2026-09-01']))
    expect(below.entries.slice(15).map((e) => (e.kind === 'date' ? e.iso : e.kind === 'fold' ? `fold ${e.count}` : e.kind))).toEqual([
      'fold 7',
      '2026-10-01',
      'fold 29',
      '2026-09-01',
      'end',
    ])
    expect(below.entries[16]).toMatchObject({ kind: 'date', iso: '2026-10-01' })
    const fold = below.entries[17]
    expect(fold).toEqual({ kind: 'fold', newest: '2026-09-30', oldest: '2026-09-02', count: 29 })
    const ahead = dayList('2026-10-16', [], new Set(['2026-11-30']))
    expect(ahead.entries[0]).toEqual({ kind: 'date', iso: '2026-11-30', ahead: true })
  })

  it('holds the list to the days that exist: a day decades back adds one fold', () => {
    const list = dayList('2026-10-16', ['1986-10-16'], new Set())
    expect(list.entries).toHaveLength(18)
    expect(list.entries[15]).toMatchObject({ kind: 'fold', newest: '2026-10-08', oldest: '1986-10-17' })
    expect(entryDate(list, 16)).toBe('1986-10-16')
  })

  it('words a range of dates and a fold', () => {
    expect(dateRangeLabel('2026-09-03', '2026-09-14', 2026)).toBe('3–14 September')
    expect(dateRangeLabel('2026-08-28', '2026-09-14', 2026)).toBe('28 August – 14 September')
    expect(dateRangeLabel('2025-12-30', '2026-01-02', 2026)).toBe('30 December 2025 – 2 January 2026')
    expect(dateRangeLabel('2024-09-03', '2024-09-14', 2026)).toBe('3–14 September 2024')
    expect(dateRangeLabel('2024-08-28', '2024-09-14', 2026)).toBe('28 August – 14 September 2024')
    expect(foldLabel({ kind: 'fold', count: 1204, oldest: '2023-01-01', newest: '2026-04-18' }, 2026)).toBe(
      '1,204 days with nothing written, 1 January 2023 – 18 April 2026',
    )
  })

  it('writes a date from its parts, the year padded to four digits', () => {
    expect(isoOfParts(987, 1, 2)).toBe('0987-01-02')
    expect(isoOfParts(2026, 3, 9)).toBe('2026-03-09')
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

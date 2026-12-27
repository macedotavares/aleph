import { describe, expect, it } from 'vitest'
import {
  calendarIso,
  calendarLabel,
  calendarOrder,
  dayHeading,
  monthHeading,
  readDayHeading,
  readMonthHeading,
  readYearHeading,
} from './calendar-names.js'
import { present } from './present.js'

describe('calendar names (docs/plans/datetree-names.md)', () => {
  it('names a month and a day as Org datetree does', () => {
    expect(monthHeading(2026, 9)).toBe('2026-09 September')
    expect(dayHeading(2026, 9, 24)).toBe('2026-09-24 Thursday')
    expect(dayHeading(2026, 1, 5)).toBe('2026-01-05 Monday')
  })

  it('reads what it writes', () => {
    expect(readMonthHeading(monthHeading(2026, 12))).toEqual({ y: 2026, m: 12 })
    expect(readDayHeading(dayHeading(2028, 2, 29))).toEqual({ y: 2028, m: 2, d: 29 })
    expect(readYearHeading('2026')).toBe(2026)
  })

  it('reads by the date, whatever the word after it', () => {
    // What a Portuguese Emacs writes, and a weekday typed wrong.
    expect(readMonthHeading('2026-09 setembro')).toEqual({ y: 2026, m: 9 })
    expect(readMonthHeading('2026-03 março')).toEqual({ y: 2026, m: 3 })
    expect(readDayHeading('2026-09-24 quinta')).toEqual({ y: 2026, m: 9, d: 24 })
    expect(readDayHeading('2026-09-24 Wednesday')).toEqual({ y: 2026, m: 9, d: 24 })
  })

  it('reads nothing else as a date', () => {
    for (const text of ['September', '24', '2026-09', '2026-13 Smarch', '2026-09 September extra', 'x 2026-09 September']) {
      expect(readMonthHeading(text)).toBeNull()
    }
    for (const text of ['24', '2026-09-24', '2026-02-30 Monday', '2026-09-24 Thursday 10am', 'Meeting 2026-09-24 Thursday']) {
      expect(readDayHeading(text)).toBeNull()
    }
    for (const text of ['26', '20261', '2026 notes']) expect(readYearHeading(text)).toBeNull()
  })

  it('shows Aleph’s own labels, from the date', () => {
    expect(calendarLabel('year', '2026')).toBe('2026')
    expect(calendarLabel('month', '2026-09 setembro')).toBe('September')
    const y = new Date().getFullYear()
    const thisYears = present(calendarLabel('day', `${y}-09-24 quinta`))
    expect(thisYears).toMatch(/^\w+day, 24 September$/)
    // A day of another year names it (your answer, 2026-10-28), but where
    // its year shows beside it.
    expect(calendarLabel('day', '2012-12-27 quinta')).toBe('Thursday, 27 December 2012')
    expect(calendarLabel('day', '2012-12-27 quinta', 'never')).toBe('Thursday, 27 December')
    // A name kept and read in another year carries its year always.
    expect(calendarLabel('day', `${y}-09-24 quinta`, 'always')).toBe(`${thisYears} ${y}`)
    expect(calendarLabel('month', '2026-09 setembro', 'always')).toBe('September 2026')
    expect(calendarLabel('year', '2026', 'always')).toBe('2026')
    expect(calendarLabel('day', 'A row')).toBeNull()
    expect(calendarIso({ y: 2026, m: 9, d: 4 })).toBe('2026-09-04')
  })

  it('orders a year, a month and a day by the date they name', () => {
    expect(calendarOrder(1, '2026')).toBe(2026)
    expect(calendarOrder(2, '2026-09 setembro')).toBe(202609)
    expect(calendarOrder(3, '2026-09-24 Thursday')).toBe(20260924)
    expect(present(calendarOrder(3, '2026-09-30 Wednesday'))).toBeLessThan(present(calendarOrder(3, '2026-10-01 Thursday')))
    // A row written at that level that names no date keeps its place.
    expect(calendarOrder(1, 'A row')).toBeNull()
    expect(calendarOrder(2, '2026')).toBeNull()
    expect(calendarOrder(3, '2026-02-30 Monday')).toBeNull()
  })
})

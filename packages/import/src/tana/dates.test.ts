import { describe, expect, it } from 'vitest'
import { dateValueText, firstDay, readJournalDate, readTanaDate } from './dates.js'

const ZONE = 'Europe/Lisbon'
const read = (text: string): string | null => {
  const date = readTanaDate(text, ZONE)
  return date === null ? null : `${date.period} ${dateValueText(date)}`
}

describe('a Tana date', () => {
  it.each([
    ['2026-10-15', 'day 2026-10-15'],
    ['2026-10-15T14:30:00', 'day 2026-10-15T14:30'],
    ['2026-10-15T23:30:00Z', 'day 2026-10-16T00:30'],
    ['2026-10-15T14:30+05:00', 'day 2026-10-15T10:30'],
    ['2026-10-15/2026-10-17', 'day 2026-10-15/2026-10-17'],
    ['2026-W42', 'week 2026-10-12/2026-10-18'],
    ['2026-W01', 'week 2025-12-29/2026-01-04'],
    ['2026-02', 'month 2026-02-01/2026-02-28'],
    ['2026', 'year 2026-01-01/2026-12-31'],
  ])('reads %s', (text, value) => {
    expect(read(text)).toBe(value)
  })

  it.each(['next week', '2026-13-01', '2026-W60', ''])('leaves “%s”', (text) => {
    expect(read(text)).toBeNull()
  })

  it('a journal part takes its granularity', () => {
    const week = readJournalDate('2026-10-15', 'week', ZONE)
    expect(week === null ? null : firstDay(week)).toBe('2026-10-12')
  })
})

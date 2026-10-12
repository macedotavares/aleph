import { describe, expect, it } from 'vitest'
import { formatDateValue } from '@aleph/shared'
import { parseNaturalDate } from './natural-dates.js'

// Friday, 9 October 2026, ten past one at night.
const REF = new Date(2026, 9, 9, 1, 10)
const read = (text: string) => {
  const v = parseNaturalDate(text, REF)
  return v === null ? null : formatDateValue(v)
}

describe('a date typed in words (DT2)', () => {
  it('reads English', () => {
    expect(read('today')).toBe('2026-10-09')
    expect(read('tomorrow')).toBe('2026-10-10')
    expect(read('next friday')).toBe('2026-10-16')
    expect(read('tomorrow 3pm')).toBe('2026-10-10T15:00')
    expect(read('fri 14:00-15:30')).toBe('2026-10-09T14:00/2026-10-09T15:30')
    expect(read('in 3 days')).toBe('2026-10-12')
    expect(read('25 dec')).toBe('2026-12-25')
    // Day first, as Portugal writes it.
    expect(read('3/11')).toBe('2026-11-03')
    // Month first, as English writes it (review, 2026-10-09).
    expect(read('october 12')).toBe('2026-10-12')
    expect(read('october 12 13:00')).toBe('2026-10-12T13:00')
    expect(read('oct 12 1pm')).toBe('2026-10-12T13:00')
    expect(read('october 12, 2027')).toBe('2027-10-12')
  })

  // "next friday" is the coming Friday, never today, as "próxima sexta" is:
  // chrono's English said next week's from Monday on (2026-10-12).
  it('reads "next" with a weekday as the coming one, a week on from the day itself', () => {
    const monday = new Date(2026, 9, 12, 9, 0)
    const on = (text: string, ref: Date) => {
      const v = parseNaturalDate(text, ref)
      return v === null ? null : formatDateValue(v)
    }
    expect(on('next friday', monday)).toBe('2026-10-16')
    expect(on('next fri', monday)).toBe('2026-10-16')
    expect(on('next tuesday', monday)).toBe('2026-10-13')
    expect(on('next monday', monday)).toBe('2026-10-19')
    expect(on('next sunday', monday)).toBe('2026-10-18')
    expect(on('next friday 2pm', monday)).toBe('2026-10-16T14:00')
    expect(on('next friday 2pm-3pm', monday)).toBe('2026-10-16T14:00/2026-10-16T15:00')
    expect(on('Next Friday', monday)).toBe('2026-10-16')
    // From the day itself, a week on.
    expect(on('next friday', REF)).toBe('2026-10-16')
    expect(on('próxima sexta', monday)).toBe('2026-10-16')
  })

  it('reads Portuguese', () => {
    expect(read('hoje')).toBe('2026-10-09')
    expect(read('amanhã')).toBe('2026-10-10')
    expect(read('amanha')).toBe('2026-10-10')
    expect(read('depois de amanhã')).toBe('2026-10-11')
    expect(read('amanhã 15h')).toBe('2026-10-10T15:00')
    expect(read('amanhã às 15h30')).toBe('2026-10-10T15:30')
    expect(read('sexta 14h-15h30')).toBe('2026-10-09T14:00/2026-10-09T15:30')
    expect(read('segunda às 10:00')).toBe('2026-10-12T10:00')
    expect(read('próxima sexta')).toBe('2026-10-16')
    expect(read('sexta que vem')).toBe('2026-10-16')
    expect(read('daqui a 3 dias')).toBe('2026-10-12')
    expect(read('em 2 semanas')).toBe('2026-10-23')
    expect(read('semana que vem')).toBe('2026-10-16')
    expect(read('25 dez')).toBe('2026-12-25')
    expect(read('3 de novembro')).toBe('2026-11-03')
  })

  it('reads nothing else as a date', () => {
    // A month and a year with no day is no date for a cell.
    expect(read('october 2012')).toBeNull()
    for (const text of ['', 'ana', 'march planning', 'lunch with ana tomorrow', '25', '15h00 de aula de']) {
      expect(read(text), text).toBeNull()
    }
  })
})

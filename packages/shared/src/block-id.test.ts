import { describe, expect, it } from 'vitest'
import { dateLabelOfId, dateOfId, datedIdOfHeading, dayBlockId, monthBlockId, newBlockId, timeOfId, yearBlockId, yearOfId } from './block-id.js'

describe('block ids (EA12c)', () => {
  it('makes a UUIDv7 holding the time it is given', () => {
    const at = Date.UTC(2026, 10, 4, 10, 14, 33, 517)
    const id = newBlockId(at)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u)
    expect(timeOfId(id)).toBe(at)
  })

  it('makes a different id each time, in the same millisecond too', () => {
    const at = Date.now()
    const ids = new Set(Array.from({ length: 1000 }, () => newBlockId(at)))
    expect(ids.size).toBe(1000)
  })

  it('reads no time from an id that holds none', () => {
    expect(timeOfId('cebac7f7-3d2e-4f5f-b1e0-21abc912ef1d')).toBeNull()
    expect(timeOfId('00000000-0000-0000-0000-000000000003')).toBeNull()
    expect(timeOfId(yearBlockId(2026))).toBeNull()
    expect(timeOfId('not an id')).toBeNull()
  })

  it('names a year by its date, and reads it back', () => {
    expect(yearBlockId(2026)).toBe('00000000-0000-0000-0003-000000002026')
    expect(yearOfId(yearBlockId(2026))).toBe(2026)
    expect(yearOfId(yearBlockId(1999))).toBe(1999)
    expect(yearOfId('00000000-0000-0000-0000-000000000003')).toBeNull()
  })

  it('names a month and a day by their date, and reads them back (EA13)', () => {
    expect(monthBlockId(2026, 11)).toBe('00000000-0000-0000-0003-000020261100')
    expect(dayBlockId(2026, 11, 5)).toBe('00000000-0000-0000-0003-000020261105')
    expect(dateOfId(monthBlockId(2026, 11))).toEqual({ y: 2026, m: 11, d: null })
    expect(dateOfId(dayBlockId(2026, 1, 31))).toEqual({ y: 2026, m: 1, d: 31 })
    // A year's id is no month's or day's, and theirs no year's.
    expect(dateOfId(yearBlockId(2026))).toBeNull()
    expect(yearOfId(monthBlockId(2026, 11))).toBeNull()
    expect(yearOfId(dayBlockId(2026, 11, 5))).toBeNull()
    expect(timeOfId(dayBlockId(2026, 11, 5))).toBeNull()
    expect(dateOfId('00000000-0000-0000-0000-000000000003')).toBeNull()
  })

  it('gives a date its words from its id, and nothing for any other id or a date no calendar holds', () => {
    expect(dateLabelOfId(dayBlockId(2027, 1, 15))).toBe('Friday, 15 January')
    expect(dateLabelOfId(monthBlockId(2027, 1))).toBe('January 2027')
    expect(dateLabelOfId(yearBlockId(2027))).toBe('2027')
    expect(dateLabelOfId(dayBlockId(2027, 2, 30))).toBeNull()
    expect(dateLabelOfId('019b5a10-0000-7000-8000-00000000b002')).toBeNull()
  })

  it("gives a month's or a day's heading the id its date gives it (docs/plans/leaner-files.md)", () => {
    expect(datedIdOfHeading('2026-11-25 Wednesday')).toBe('00000000-0000-0000-0003-000020261125')
    expect(datedIdOfHeading(' 2026-11 November ')).toBe('00000000-0000-0000-0003-000020261100')
    for (const text of ['2026', 'Notes 2026-11-25', '2026-02-30 Monday', '2026-11-25 Wednesday  :tag:']) {
      expect(datedIdOfHeading(text)).toBeNull()
    }
  })
})

// What the timestamp readers refuse, and how they read the forms at their
// edges (O7 of the test audit): a date or a time that cannot exist, an ISO
// time with no offset, one with, and a drawer with no `:CREATED:` on an id
// that holds a time and on one that holds none.

import { describe, expect, it } from 'vitest'
import { createdOfId, parseCreatedValue, parseOrgLocalTimestamp } from './timestamp.js'

const ZONE = 'UTC'
const at = (y: number, mo: number, d: number, h = 0, min = 0, ms = 0) => Date.UTC(y, mo - 1, d, h, min) + ms

describe('a created time that cannot exist', () => {
  it('is none, in Org’s form: a month 0 or 13, a day 0 or 32, 30 February, 24:00, minute 60', () => {
    for (const raw of [
      '[2026-13-01 Tue 10:00]',
      '[2026-00-10 Tue 10:00]',
      '[2026-01-32 Tue 10:00]',
      '[2026-01-00 Tue 10:00]',
      '[2026-02-30 Mon 10:00]',
      '[2026-02-29 Sun 10:00]',
      '[2026-02-28 Sat 24:00]',
      '[2026-02-28 Sat 10:60]',
      '[2026-13-01 Tue]',
    ]) {
      expect(parseCreatedValue(raw, ZONE), raw).toBeNull()
    }
  })

  it('is none, in ISO form with no offset: the same limits, and 60 seconds', () => {
    for (const raw of ['2026-13-01T10:30', '2026-02-30T10:30', '2026-06-01T24:00', '2026-06-01T10:60', '2026-06-01T10:30:60']) {
      expect(parseCreatedValue(raw, ZONE), raw).toBeNull()
    }
  })

  it('is none for text that is no time at all', () => {
    for (const raw of ['', 'x', '2026', '[x]', '[2026-06-01 Mon 10:30 extra]', '2026-06-01Tgarbage']) expect(parseCreatedValue(raw, ZONE), raw).toBeNull()
  })

  it('reads a leap day, and a time at the day’s last minute', () => {
    expect(parseCreatedValue('[2028-02-29 Tue 23:59]', ZONE)).toBe(at(2028, 2, 29, 23, 59))
    expect(parseCreatedValue('[2026-06-01 Mon]', ZONE)).toBe(at(2026, 6, 1))
  })
})

describe('an ISO time', () => {
  it('with no offset reads in the zone, with seconds and milliseconds kept', () => {
    expect(parseCreatedValue('2026-06-01T10:30', ZONE)).toBe(at(2026, 6, 1, 10, 30))
    expect(parseCreatedValue('2026-06-01t10:30:15', ZONE)).toBe(at(2026, 6, 1, 10, 30, 15_000))
    expect(parseCreatedValue('2026-06-01T10:30:15.25', ZONE)).toBe(at(2026, 6, 1, 10, 30, 15_250))
    expect(parseCreatedValue('2026-06-01T10:30', 'Asia/Tokyo')).toBe(at(2026, 6, 1, 1, 30))
  })

  it('with an offset is that moment, whatever the zone', () => {
    expect(parseCreatedValue('2026-06-01T10:30:00+02:00', 'Asia/Tokyo')).toBe(at(2026, 6, 1, 8, 30))
    expect(parseCreatedValue('2026-06-01T10:30:00Z', 'Asia/Tokyo')).toBe(at(2026, 6, 1, 10, 30))
  })
})

describe('Org’s timestamp read leniently', () => {
  it('takes a day name in any language, and no time', () => {
    expect(parseOrgLocalTimestamp('[2026-06-01 Mon 10:30]', ZONE)).toBe(at(2026, 6, 1, 10, 30))
    expect(parseOrgLocalTimestamp('[2026-06-01 seg 10:30]', ZONE)).toBe(at(2026, 6, 1, 10, 30))
    expect(parseOrgLocalTimestamp('[2026-06-01 Mon]', ZONE)).toBe(at(2026, 6, 1))
    expect(parseOrgLocalTimestamp('[2026-06-01]', ZONE)).toBe(at(2026, 6, 1))
  })

  it('refuses a time or a date that cannot exist, and text outside brackets', () => {
    for (const raw of ['[2026-06-01 Mon 24:00]', '[2026-06-01 Mon 10:60]', '[2026-02-30 Mon]', '[2026-13-01 Mon]', '2026-06-01 Mon', '[x]', '']) {
      expect(parseOrgLocalTimestamp(raw, ZONE), raw).toBeNull()
    }
  })
})

describe('a creation read from an id', () => {
  it('is the minute the id holds, for an id that holds a time', () => {
    const ms = Number.parseInt('01a1b3471ecf', 16)
    expect(createdOfId('01a1b347-1ecf-7bf3-9a90-1cff680fe23f')).toBe(Math.floor(ms / 60_000) * 60_000)
  })

  it('is none for an id that holds no time, never the start of 1970', () => {
    expect(createdOfId('aa000000-0000-4000-a000-000000000001')).toBeNull()
    expect(createdOfId('not-an-id')).toBeNull()
  })
})

// What a walk's row and Came by read (TR3, docs/plans/trails.md).
import { describe, expect, it } from 'vitest'
import { cameByParts, walkTime } from './walk-label.js'

describe('Came by', () => {
  it('reads one walk by its stops, several by their count', () => {
    expect(cameByParts([{ stops: 5, kept: null }])).toEqual(['5 stops'])
    expect(cameByParts([{ stops: 5, kept: null }, { stops: 4, kept: null }, { stops: 7, kept: null }])).toEqual(['3 walks'])
  })

  it('names a kept walk by its trail, and counts the rest', () => {
    expect(cameByParts([{ stops: 5, kept: 'Why step 3 loses people' }])).toEqual(['Why step 3 loses people'])
    expect(cameByParts([
      { stops: 5, kept: null },
      { stops: 5, kept: 'Why step 3 loses people' },
      { stops: 4, kept: null },
    ])).toEqual(['Why step 3 loses people', '2 more walks'])
    expect(cameByParts([{ stops: 5, kept: 'A trail' }, { stops: 4, kept: null }])).toEqual(['A trail', '1 more walk'])
  })
})

describe('a walk\'s time', () => {
  it('reads the time, with the date where days list together', () => {
    const at = new Date(2026, 9, 6, 9, 5).getTime()
    expect(walkTime(at, false)).toBe('09:05')
    expect(walkTime(at, true)).toBe('Tue 6 Oct, 09:05')
  })
})

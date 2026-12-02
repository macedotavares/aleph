import { describe, expect, it } from 'vitest'
import { amount, countWords, digits, secondsSoFar, timeLeft } from './status-words.js'

describe('the words of a wait (EA15d)', () => {
  it('writes digits with thousands separators', () => {
    expect(digits(0)).toBe('0')
    expect(digits(999)).toBe('999')
    expect(digits(45901)).toBe('45,901')
    expect(digits(1000000)).toBe('1,000,000')
  })

  it('agrees a unit with its number, in each of the three units', () => {
    expect(amount(1, 'nodes')).toBe('1 node')
    expect(amount(1, 'files')).toBe('1 file')
    expect(amount(1, 'changes')).toBe('1 change')
    expect(amount(0, 'nodes')).toBe('0 nodes')
    expect(amount(2, 'files')).toBe('2 files')
    expect(amount(18400, 'changes')).toBe('18,400 changes')
  })

  it('counts done of total, the unit agreeing with the total and done never past it', () => {
    expect(countWords(1200, 4000, 'nodes')).toBe('1,200 of 4,000 nodes')
    expect(countWords(312, 843, 'files')).toBe('312 of 843 files')
    expect(countWords(3100, 18400, 'changes')).toBe('3,100 of 18,400 changes')
    expect(countWords(0, 1, 'nodes')).toBe('0 of 1 node')
    expect(countWords(7, 5, 'nodes')).toBe('5 of 5 nodes')
  })

  it('says the time left in a minute, minutes or hours', () => {
    expect(timeLeft(20)).toBe('about a minute left')
    expect(timeLeft(89)).toBe('about a minute left')
    expect(timeLeft(90)).toBe('about 2 minutes left')
    expect(timeLeft(720)).toBe('about 12 minutes left')
    expect(timeLeft(90 * 60 - 1)).toBe('about 90 minutes left')
    expect(timeLeft(90 * 60)).toBe('about 2 hours left')
    expect(timeLeft(3 * 3600)).toBe('about 3 hours left')
  })

  it('says how long a wait has run: seconds under a minute, then minutes and seconds', () => {
    expect(secondsSoFar(0)).toBe('0 s')
    expect(secondsSoFar(15_000)).toBe('15 s')
    expect(secondsSoFar(20_999)).toBe('20 s')
    expect(secondsSoFar(59_999)).toBe('59 s')
    expect(secondsSoFar(60_000)).toBe('1 min')
    expect(secondsSoFar(80_000)).toBe('1 min 20 s')
    expect(secondsSoFar(125_000)).toBe('2 min 5 s')
  })
})

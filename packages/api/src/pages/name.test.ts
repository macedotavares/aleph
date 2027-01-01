import { describe, expect, it } from 'vitest'
import { nameOf, yearUnder } from './name.js'

describe('the name of a node of the Calendar', () => {
  it.each([
    ['year', '2026', '2026', '2026'],
    ['month', '2026-12 December', 'December 2026', 'December'],
    ['day', '2026-12-26 Saturday', 'Saturday, 26 December 2026', 'Saturday, 26 December'],
  ])('is a %s in words, and leaves out its year under a row that says it', (calendar, content, alone, under) => {
    expect(nameOf({ content, calendar })).toBe(alone)
    expect(nameOf({ content, calendar }, 'never')).toBe(under)
    expect(yearUnder({ content, calendar })).toBe('never')
  })

  it.each<[string, { content: string; kind?: string; calendar?: unknown }]>([
    ['a node outside the Calendar', { content: '2026-12-26 Saturday' }],
    ['a word nobody knows', { content: '2026-12-26 Saturday', calendar: 'week' }],
    ['a number', { content: '2026', calendar: 2026 }],
    ['an object', { content: '2026', calendar: { level: 'year' } }],
    ['a heading that reads as no date', { content: 'A day out', calendar: 'day' }],
    ['a date that doesn’t exist', { content: '2026-02-30 Monday', calendar: 'day' }],
    ['a heading of another level', { content: '2026', calendar: 'day' }],
    ['a node of a kind', { content: '2026', kind: 'code', calendar: 'year' }],
  ])('is none for %s', (_what, block) => {
    expect(nameOf(block)).toBeNull()
    expect(yearUnder(block)).toBe('always')
  })
})

import { describe, expect, it } from 'vitest'
import { defaultVariablesFor, liveVariablesFor, resolveSystemVariable } from './system-variables.js'

describe('system variables', () => {
  const ctx = {
    createdAt: new Date(2026, 8, 1, 8, 5).getTime(),
    updatedAt: new Date(2026, 9, 12, 17, 30).getTime(),
    closedAt: new Date(2026, 9, 12, 18, 0).getTime(),
    now: new Date(2026, 9, 13, 11, 45),
  }

  it('reads the block’s times and the clock', () => {
    expect(resolveSystemVariable('created', ctx)).toEqual({ start: { y: 2026, m: 9, d: 1, time: { h: 8, min: 5 } }, end: null })
    expect(resolveSystemVariable('edited', ctx)).toEqual({ start: { y: 2026, m: 10, d: 12, time: { h: 17, min: 30 } }, end: null })
    expect(resolveSystemVariable('now', ctx)).toEqual({ start: { y: 2026, m: 10, d: 13, time: { h: 11, min: 45 } }, end: null })
    expect(resolveSystemVariable('today', ctx)).toEqual({ start: { y: 2026, m: 10, d: 13, time: null }, end: null })
  })

  it('reads when a task was done, and nothing while it is open', () => {
    expect(resolveSystemVariable('done', ctx)).toEqual({ start: { y: 2026, m: 10, d: 12, time: { h: 18, min: 0 } }, end: null })
    expect(resolveSystemVariable('done', { ...ctx, closedAt: null })).toBeNull()
  })

  it('offers each use only what means something there', () => {
    expect(liveVariablesFor('date').map(v => v.id)).toEqual(['created', 'edited', 'done'])
    expect(defaultVariablesFor('date').map(v => v.id)).toEqual(['created', 'today', 'now'])
    expect(liveVariablesFor('free')).toEqual([])
  })
})

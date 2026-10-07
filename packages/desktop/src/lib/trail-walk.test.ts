import { describe, expect, it } from 'vitest'
import { returnStop, trailStep } from './trail-walk.js'

// The trail of the plan's example: two stops, a comment of the trail's own,
// a side trail, and two more stops.
const MAIN = ['funnel', 'interview', 'comment', 'side', 'habit', 'step3']

describe('trailStep', () => {
  it('counts every child, the trail\'s own comments and side trails included', () => {
    expect(trailStep(MAIN, 'comment')).toEqual({ position: 3, count: 6, prev: 'interview', next: 'side' })
    expect(trailStep(MAIN, 'side')).toEqual({ position: 4, count: 6, prev: 'comment', next: 'habit' })
  })

  it('has no previous at the first stop and no next at the last', () => {
    expect(trailStep(MAIN, 'funnel')).toMatchObject({ position: 1, prev: null, next: 'interview' })
    expect(trailStep(MAIN, 'step3')).toMatchObject({ position: 6, prev: 'habit', next: null })
  })

  it('is null for a block the trail doesn\'t hold', () => {
    expect(trailStep(MAIN, 'elsewhere')).toBeNull()
    expect(trailStep([], 'funnel')).toBeNull()
  })
})

describe('returnStop', () => {
  it('leads to the stop after the side trail', () => {
    expect(returnStop(MAIN, 'side')).toBe('habit')
  })

  it('leads to the side trail itself when it is the last stop', () => {
    expect(returnStop(['a', 'side'], 'side')).toBe('side')
  })

  it('is null when the outer trail doesn\'t hold it', () => {
    expect(returnStop(MAIN, 'other')).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { crumbsToFold } from './crumb-fold.js'

const W = [80, 50, 60, 140, 160, 170, 160]

describe('crumbsToFold', () => {
  it('folds nothing when the path fits', () => {
    expect(crumbsToFold(W, 24, 2, 2000)).toBe(0)
    expect(crumbsToFold([80, 50], 24, 2, 100)).toBe(0)
  })

  it('folds the crumbs after the first, keeping as many of the last as fit', () => {
    // 80 + 2 + 24 = 106, then 160, 170, 160 from the end: 106 + 162 + 172 = 440.
    expect(crumbsToFold(W, 24, 2, 440)).toBe(4)
    expect(crumbsToFold(W, 24, 2, 439)).toBe(5)
    expect(crumbsToFold(W, 24, 2, 602)).toBe(3)
  })

  it('keeps the first and the last when even those overflow', () => {
    expect(crumbsToFold(W, 24, 2, 100)).toBe(5)
  })

  it('folds one crumb at least when it folds at all', () => {
    expect(crumbsToFold([80, 50, 60], 24, 2, 150)).toBe(1)
  })
})

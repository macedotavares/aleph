// A page's vector for Related (RB1): its own, plus a decayed mean per level
// of its descendants', normalised.

import { describe, expect, it } from 'vitest'
import { rankVector } from './related-vector.js'

const v = (...xs: number[]) => Float32Array.from(xs)

describe('rankVector', () => {
  it('is a leaf’s own vector, normalised', () => {
    expect([...rankVector(v(3, 4), [], 0.5)]).toEqual([0.6, 0.8].map((x) => Math.fround(x)))
  })

  it('adds each level’s mean, decayed per level', () => {
    // own (1,0); level 1 mean (0,1) at 0.5; level 2 mean (0,1) at 0.25.
    const r = rankVector(v(1, 0), [[v(0, 1), v(0, 1)], [v(0, 2), v(0, 0)]], 0.5)
    const y = 0.5 + 0.25
    const n = Math.hypot(1, y)
    expect(r[0]).toBeCloseTo(1 / n, 6)
    expect(r[1]).toBeCloseTo(y / n, 6)
  })

  it('takes a mean, so a level’s size doesn’t weigh', () => {
    const few = rankVector(v(1, 0), [[v(0, 1)]], 0.5)
    const many = rankVector(v(1, 0), [Array.from({ length: 40 }, () => v(0, 1))], 0.5)
    expect(many[1]).toBeCloseTo(few[1]!, 6)
  })

  it('skips an empty level, keeping the deeper one’s weight', () => {
    const r = rankVector(v(1, 0), [[], [v(0, 1)]], 0.5)
    const n = Math.hypot(1, 0.25)
    expect(r[1]).toBeCloseTo(0.25 / n, 6)
  })

  it('leaves the stored vectors alone', () => {
    const own = v(1, 0)
    rankVector(own, [[v(0, 1)]], 0.5)
    expect([...own]).toEqual([1, 0])
  })
})

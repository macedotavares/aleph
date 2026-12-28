// The page's glide to the caret's line (backlog #2140): from rest it closes
// a line's distance in a glide of about 300 ms with no overshoot, no frame
// moving it more than a quarter of the way; a second move before it rests
// keeps its speed; a stall is taken as one frame's step of at most 100 ms.

import { describe, expect, it } from 'vitest'
import { glideStep, gliding, restingGlide } from './page-glide.js'

const FRAME = 1000 / 60

/** The glide's distance after each of `n` frames from `start` ms. */
function run(glide: ReturnType<typeof restingGlide>, n: number, start = 1000): number[] {
  const offs: number[] = []
  for (let i = 1; i <= n; i++) {
    glideStep(glide, start + i * FRAME)
    offs.push(glide.off)
  }
  return offs
}

describe('the page glide', () => {
  it('closes a line from rest with no overshoot, moves in the first frame, and lands at rest in about 300 ms', () => {
    const glide = { ...restingGlide(), off: 26 }
    const offs = run(glide, 30)
    expect(offs[0]).toBeLessThan(26)
    expect(offs[0]).toBeGreaterThan(20)
    let before = 26
    for (const off of offs) {
      expect(off).toBeGreaterThanOrEqual(0)
      expect(off).toBeLessThanOrEqual(before)
      expect(before - off).toBeLessThan(26 / 4)
      before = off
    }
    const landed = offs.indexOf(0)
    expect(landed).toBeGreaterThan(6)
    expect(landed * FRAME).toBeLessThan(320)
    expect(gliding(glide)).toBe(false)
    expect(glide.at).toBe(0)
  })

  it('keeps its speed through a second move before it rests, as a held Enter makes', () => {
    const glide = { ...restingGlide(), off: 26 }
    run(glide, 4)
    glide.off += 26
    const from = glide.off
    // The same distance from rest: a glide that started again at each press.
    const again = { ...restingGlide(), off: from }
    run(glide, 1, 1000 + 4 * FRAME)
    run(again, 1, 1000 + 4 * FRAME)
    expect(from - glide.off).toBeGreaterThan(1.5 * (from - again.off))
    expect(glide.off).toBeGreaterThan(0)
  })

  it('takes a stall as one step of at most 100 ms, and at rest changes nothing', () => {
    const glide = { ...restingGlide(), off: 300 }
    glideStep(glide, 1000)
    const after = glide.off
    const capped = { ...glide }
    glideStep(glide, 1000 + 5000)
    glideStep(capped, 1000 + 100)
    expect(glide.off).toBeCloseTo(capped.off, 9)
    expect(glide.off).toBeLessThan(after)

    const still = restingGlide()
    glideStep(still, 5000)
    expect(still).toEqual(restingGlide())
  })
})

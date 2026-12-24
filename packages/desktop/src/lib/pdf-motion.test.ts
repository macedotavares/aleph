import { describe, expect, it } from 'vitest'
import { flipAt, flipBox, flipFrom, flipTransform, type Box } from './pdf-motion.js'

// The zoom step's transform (Step 25b): it maps the page's new box onto its
// old one from `.pdfViewer`'s top-left corner, and the point the step is round
// stays where it is at every progress.

/** Where `transform` (from `origin`) draws the client point `p`. */
function drawn(f: { s: number; x: number; y: number }, origin: { x: number; y: number }, p: { x: number; y: number }) {
  return { x: origin.x + f.x + f.s * (p.x - origin.x), y: origin.y + f.y + f.s * (p.y - origin.y) }
}

/** The transform `progress` of the way from `f` to none. */
const eased = (f: { s: number; x: number; y: number }, progress: number) => ({
  s: f.s + (1 - f.s) * progress,
  x: f.x * (1 - progress),
  y: f.y * (1 - progress),
})

describe('flipFrom', () => {
  const origin = { x: 40, y: 100 }

  it('halves a box that doubled, and puts the old box back', () => {
    const before: Box = { left: 60, top: 140, width: 300, height: 400 }
    const after: Box = { left: 80, top: 180, width: 600, height: 800 }
    const f = flipFrom(before, after, origin)
    expect(f.s).toBe(0.5)
    const topLeft = drawn(f, origin, { x: after.left, y: after.top })
    expect(topLeft.x).toBeCloseTo(before.left, 9)
    expect(topLeft.y).toBeCloseTo(before.top, 9)
    const bottomRight = drawn(f, origin, { x: after.left + after.width, y: after.top + after.height })
    expect(bottomRight.x).toBeCloseTo(before.left + before.width, 9)
    expect(bottomRight.y).toBeCloseTo(before.top + before.height, 9)
  })

  it('is the identity when the boxes match', () => {
    const box: Box = { left: 12, top: 34, width: 500, height: 700 }
    expect(flipFrom(box, box, origin)).toEqual({ s: 1, x: 0, y: 0 })
  })

  it('gives the picture a tween shows part of the way, box and all', () => {
    const before: Box = { left: 60, top: 140, width: 300, height: 400 }
    const after: Box = { left: 80, top: 180, width: 600, height: 800 }
    const f = flipFrom(before, after, origin)
    // At its start the old box, at its end the new one, halfway their middle.
    expect(flipBox(flipAt(f, 0), after, origin)).toEqual(before)
    expect(flipBox(flipAt(f, 1), after, origin)).toEqual(after)
    expect(flipBox(flipAt(f, 0.5), after, origin)).toEqual({ left: 70, top: 160, width: 450, height: 600 })
  })

  it('writes the transform as CSS', () => {
    expect(flipTransform({ s: 0.5, x: -10, y: 4 })).toBe('translate(-10px, 4px) scale(0.5)')
  })

  it('keeps the point the step is round where it is, at three progresses', () => {
    // The point sits a third across and a quarter down the page, and the page grows by 1.2.
    const before: Box = { left: 100, top: 50, width: 500, height: 700 }
    const at = { x: before.left + before.width / 3, y: before.top + before.height / 4 }
    const after: Box = { left: 20, top: -90, width: 600, height: 840 }
    // The step scrolled the pages until the point stood at `at` again.
    const shifted: Box = { left: at.x - (at.x - before.left) * 1.2, top: at.y - (at.y - before.top) * 1.2, width: after.width, height: after.height }
    const f = flipFrom(before, shifted, origin)
    for (const progress of [0, 0.3, 0.8]) {
      const p = drawn(eased(f, progress), origin, at)
      expect(p.x).toBeCloseTo(at.x, 9)
      expect(p.y).toBeCloseTo(at.y, 9)
    }
  })
})

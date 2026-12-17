// A cover's place under a drag (docs/plans/page-icons-and-covers.md, 3b).

import { describe, expect, it } from 'vitest'
import { coverOverflow, draggedCoverY, keptCoverY } from './cover-position.js'

describe("a cover's place", () => {
  it('measures what the band crops off the picture’s height, none when it crops only the sides', () => {
    // A 3:2 photo across a 1200 × 280 band: drawn 1200 × 800, 520 cropped.
    expect(coverOverflow({ width: 3000, height: 2000 }, { width: 1200, height: 280 })).toBe(520)
    // A panorama wider than the band: drawn to the band's height, its sides cropped.
    expect(coverOverflow({ width: 6000, height: 1000 }, { width: 1200, height: 280 })).toBe(0)
    expect(coverOverflow({ width: 0, height: 0 }, { width: 1200, height: 280 })).toBe(0)
  })

  it('follows the pointer: a drag down shows more of the top, held within 0 to 100', () => {
    expect(draggedCoverY(50, 52, 520)).toBe(40)
    expect(draggedCoverY(50, -104, 520)).toBe(70)
    expect(draggedCoverY(10, 1000, 520)).toBe(0)
    expect(draggedCoverY(90, -1000, 520)).toBe(100)
    // Nothing cropped off vertically: the picture stays.
    expect(draggedCoverY(50, 80, 0)).toBe(50)
  })

  it('keeps a place to a tenth', () => {
    expect(keptCoverY(33.333)).toBe(33.3)
    expect(keptCoverY(-4)).toBe(0)
    expect(keptCoverY(104)).toBe(100)
  })
})

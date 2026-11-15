import { describe, expect, it } from 'vitest'
import { pointerTooltipAt } from './pointer-tooltip.js'

const view = { width: 1000, height: 800 }
const size = { width: 200, height: 90 }

describe('a tooltip that follows the pointer', () => {
  it('opens below and right of the pointer where there is room', () => {
    expect(pointerTooltipAt(100, 100, size, view)).toEqual({ left: 114, top: 114 })
  })

  it('opens on the side with room near the right and the bottom edges', () => {
    expect(pointerTooltipAt(900, 760, size, view)).toEqual({ left: 900 - 14 - 200, top: 760 - 14 - 90 })
  })

  it('stays inside the window when neither side has room', () => {
    expect(pointerTooltipAt(150, 400, { width: 990, height: 90 }, view).left).toBe(8 + 0)
  })
})

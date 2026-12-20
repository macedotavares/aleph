// Where a press beside a pill puts the caret. A pill that wraps has a box per
// line, and its bounding box is as wide as its widest line: a press right of
// a shorter last line fell inside it and selected the pill, so only a press
// beside the first line placed the caret (TASKS.md, Outliner, 2026-10-18).

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { PillWidget, slotAt } from './PillWidget.js'
import { present } from '@aleph/shared'

const line = (left: number, right: number, top: number) => ({ left, right, top, bottom: top + 20 })

describe('slotAt', () => {
  const one = [line(100, 300, 0)]
  it('maps a one-line pill by x: left of it, on it, right of it', () => {
    expect(slotAt(one, 90, 10)).toBe('caretLeft')
    expect(slotAt(one, 200, 10)).toBe('selected')
    expect(slotAt(one, 310, 10)).toBe('caretRight')
  })

  // Three lines: the first from x 100 to the cell's edge, the last shorter.
  const wrapped = [line(100, 600, 0), line(0, 600, 24), line(0, 250, 48)]
  it('puts the caret right of a wrapped pill beside its last line', () => {
    expect(slotAt(wrapped, 400, 58)).toBe('caretRight')
  })

  it('selects the pill on any line of its text', () => {
    expect(slotAt(wrapped, 400, 10)).toBe('selected')
    expect(slotAt(wrapped, 400, 34)).toBe('selected')
    expect(slotAt(wrapped, 200, 58)).toBe('selected')
  })

  it('reads the nearest line for a press between lines or below the last', () => {
    expect(slotAt(wrapped, 400, 70)).toBe('caretRight')
    expect(slotAt(wrapped, 400, 47)).toBe('caretRight')
  })

  it('keeps the left slot to the first line', () => {
    expect(slotAt(wrapped, 50, 10)).toBe('caretLeft')
  })

  it('selects with no boxes to read', () => {
    expect(slotAt([], 0, 0)).toBe('selected')
  })
})

describe('a control after the pill', () => {
  it('keeps a double press its own: the pill does not open its editor', () => {
    const onEditCanonical = vi.fn()
    const { container } = render(
      <PillWidget
        content="[[id:72a2170a-96da-41d5-8fa6-75075fe35014][a passage]]"
        blockId="b1"
        onDetach={vi.fn()}
        onAddText={vi.fn()}
        onEditCanonical={onEditCanonical}
        after={<button type="button" className="arrow">↗</button>}
      />,
    )
    fireEvent.doubleClick(present(container.querySelector('.arrow')))
    expect(onEditCanonical).not.toHaveBeenCalled()
    fireEvent.doubleClick(present(container.querySelector('.clone-pill')))
    expect(onEditCanonical).toHaveBeenCalledTimes(1)
  })
})

describe("a widget whose blank is its row cell's (a clone card)", () => {
  const press = { button: 0, detail: 1 }
  const draw = (yieldsBlank: boolean, onPress: () => void) =>
    render(
      <PillWidget
        content="[[id:72a2170a-96da-41d5-8fa6-75075fe35014][a passage]]"
        blockId="b1"
        onDetach={vi.fn()}
        onAddText={vi.fn()}
        row
        yieldsBlank={yieldsBlank}
        onPress={onPress}
      />,
    ).container

  it("takes no press beside the pill, and keeps the pill's own", () => {
    const onPress = vi.fn()
    const container = draw(true, onPress)
    fireEvent.mouseDown(present(container.querySelector('.pill-widget')), press)
    expect(onPress).not.toHaveBeenCalled()
    fireEvent.mouseDown(present(container.querySelector('.clone-pill')), press)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('takes a press beside the pill otherwise, to place its caret', () => {
    const onPress = vi.fn()
    const container = draw(false, onPress)
    fireEvent.mouseDown(present(container.querySelector('.pill-widget')), press)
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})

// A press on the chip of a clone of a file node (U4 Step 28): a file with a
// figure answers it at once, and any other file waits out the double-click
// window before its app takes the window. A double-click renames.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { present } from '@aleph/shared'
import { PillWidget } from './PillWidget.js'

const IMAGE = '[[file:assets/harbour.png][harbour.png]]'
const TEXT = '[[file:assets/ferry.txt][ferry.txt]]'
const GRACE = 250

function renderPill(content: string) {
  const onChipClick = vi.fn()
  const onChipRename = vi.fn()
  render(
    <PillWidget
      content={content}
      blockId="b1"
      onDetach={vi.fn()}
      onAddText={vi.fn()}
      onEditCanonical={vi.fn()}
      onChipClick={onChipClick}
      onChipRename={onChipRename}
    />,
  )
  return { onChipClick }
}

const chip = (): Element => present(document.querySelector('.file-chip'))
const press = (detail: number) => fireEvent.mouseDown(chip(), { detail })

describe("a press on a clone's chip", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('a press on the chip of a file with a figure opens it at once', () => {
    const { onChipClick } = renderPill(IMAGE)
    press(1)
    expect(onChipClick).toHaveBeenCalledWith('assets/harbour.png')
  })

  it('a press on the chip of a file with no figure opens it once the double-click window passes', () => {
    const { onChipClick } = renderPill(TEXT)
    press(1)
    expect(onChipClick).not.toHaveBeenCalled()
    vi.advanceTimersByTime(GRACE)
    expect(onChipClick).toHaveBeenCalledTimes(1)
    expect(onChipClick).toHaveBeenCalledWith('assets/ferry.txt')
  })

  it('a double-click opens a figure once and a file with no figure never', () => {
    const image = renderPill(IMAGE)
    press(1)
    press(2)
    vi.advanceTimersByTime(GRACE)
    expect(image.onChipClick).toHaveBeenCalledTimes(1)

    document.body.innerHTML = ''
    const text = renderPill(TEXT)
    press(1)
    press(2)
    vi.advanceTimersByTime(GRACE)
    expect(text.onChipClick).not.toHaveBeenCalled()
  })
})

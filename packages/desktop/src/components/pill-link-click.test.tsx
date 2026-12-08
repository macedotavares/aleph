// A link inside a clone pill is still a link — and the pill is still editable.
//
// A row renders as a `PillWidget` rather than an editor when its block has
// more than one rendering, i.e. when it is a clone. The widget owned mousedown
// outright to drive its three caret slots, so a click on an `[[id:…]]` link
// inside it never reached the link handler: the pill filled solid with the
// accent and the app went nowhere. Both rows reported were clones, which is
// what they had in common.
//
// Following the link and double-clicking to edit the clone's own text are the
// same opening gesture, and nothing can tell them apart until the double-click
// window has passed. So a link inside a pill — and only there — waits that
// window out, and a second press calls the follow off.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { present } from '@aleph/shared'
import { PillWidget } from './PillWidget.js'

const LINK = '[[id:11111111-aaaa-4bbb-8ccc-222222222222][this will be a clone]]'
const GRACE = 250

type Props = Parameters<typeof PillWidget>[0]

function renderPill(props: Partial<Props> = {}) {
  const onLinkMouseDown = vi.fn((e: { preventDefault: () => void }) => { e.preventDefault() })
  const onEditCanonical = vi.fn()
  render(
    <PillWidget
      content={LINK}
      blockId="b1"
      onDetach={vi.fn()}
      // Supplying this is what makes the pill editable rather than read-only.
      // A read-only pill answers every click with `selected`, so without it
      // the caret slots below would never move.
      onAddText={vi.fn()}
      onEditCanonical={onEditCanonical}
      onLinkMouseDown={onLinkMouseDown}
      {...props}
    />,
  )
  return { onLinkMouseDown, onEditCanonical }
}

const link = (): Element => present(document.querySelector('.inline-link'))
const pill = (): HTMLElement => present(document.querySelector<HTMLElement>('.clone-pill'))
const slot = (): string | null =>
  document.querySelector('.pill-widget')?.getAttribute('data-slot') ?? null

/**
 * Give the pill a real box so the caret-slot arithmetic works.
 *
 * jsdom measures everything as zero, so without this every click lands
 * "inside" the pill and the three slots collapse into one.
 */
function measurePill(left: number, right: number): void {
  const box = { left, right, top: 0, bottom: 20, width: right - left, height: 20, x: left, y: 0 } as DOMRect
  pill().getBoundingClientRect = () => box
  // One line: the press reads the pill's box per line (`slotAt`).
  pill().getClientRects = () => [box] as unknown as DOMRectList
}

describe('clicking inside a clone pill', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('renders the link, so there is something to click', () => {
    renderPill()
    expect(link().textContent).toBe('this will be a clone')
  })

  it('follows the link once the double-click window passes', () => {
    const { onLinkMouseDown } = renderPill()
    fireEvent.mouseDown(link(), { detail: 1 })
    expect(onLinkMouseDown).not.toHaveBeenCalled()
    vi.advanceTimersByTime(GRACE)
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })

  it('leaves the caret slot alone while it waits', () => {
    // The reported symptom: the pill took the click for itself and filled
    // solid with the accent.
    renderPill()
    measurePill(100, 200)
    fireEvent.mouseDown(pill(), { clientX: 50 })
    expect(slot()).toBe('caretLeft')
    fireEvent.mouseDown(link(), { clientX: 150, detail: 1 })
    vi.advanceTimersByTime(GRACE)
    expect(slot()).toBe('caretLeft')
  })

  it('calls the follow off when a second press lands', () => {
    // The exception: a double-click on the link edits the clone's own text
    // rather than navigating away from it.
    const { onLinkMouseDown } = renderPill()
    fireEvent.mouseDown(link(), { detail: 1 })
    fireEvent.mouseDown(link(), { detail: 2 })
    vi.advanceTimersByTime(GRACE * 4)
    expect(onLinkMouseDown).not.toHaveBeenCalled()
  })

  it('lets the double-click reach the editor', () => {
    const { onEditCanonical } = renderPill()
    fireEvent.mouseDown(link(), { detail: 1 })
    fireEvent.mouseDown(link(), { detail: 2 })
    fireEvent.doubleClick(link())
    vi.advanceTimersByTime(GRACE * 4)
    expect(onEditCanonical).toHaveBeenCalledTimes(1)
  })

  it('does not wait when Alt-clicking, which peeks in place', () => {
    // An in-place portal is not a navigation, so there is no competing
    // double-click to wait for.
    const { onLinkMouseDown } = renderPill()
    fireEvent.mouseDown(link(), { altKey: true, detail: 1 })
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })

  it('does not wait on a pill that cannot edit its own text', () => {
    // No `onEditCanonical`, so there is no second gesture to disambiguate.
    const onLinkMouseDown = vi.fn((e: { preventDefault: () => void }) => { e.preventDefault() })
    render(
      <PillWidget
        content={LINK}
        blockId="b4"
        onDetach={vi.fn()}
        onAddText={vi.fn()}
        onLinkMouseDown={onLinkMouseDown}
      />,
    )
    fireEvent.mouseDown(link(), { detail: 1 })
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })

  it('follows the link from a read-only pill too', () => {
    // The read-only variant answers every click with `selected` and returns
    // early, so the link check has to sit in front of that.
    const onLinkMouseDown = vi.fn((e: { preventDefault: () => void }) => { e.preventDefault() })
    render(
      <PillWidget content={LINK} blockId="b3" onDetach={vi.fn()} onLinkMouseDown={onLinkMouseDown} />,
    )
    fireEvent.mouseDown(link(), { detail: 1 })
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })

  it('still selects the pill when the click misses the link', () => {
    // The caret-slot model has to survive: a clone is an atom you can select,
    // and only a click ON a link is a navigation.
    const { onLinkMouseDown } = renderPill()
    measurePill(100, 200)
    fireEvent.mouseDown(pill(), { clientX: 50 })
    expect(slot()).toBe('caretLeft')
    const bare = pill().querySelector('.inline-link')?.nextSibling
    fireEvent.mouseDown((bare as Element) ?? pill(), { clientX: 150 })
    expect(onLinkMouseDown).not.toHaveBeenCalled()
    expect(slot()).toBe('selected')
  })

  it('selects as before on a pill with no link in it', () => {
    renderPill({ content: 'Monsaraz' })
    measurePill(100, 200)
    expect(document.querySelector('.inline-link')).toBeNull()
    fireEvent.mouseDown(pill(), { clientX: 50 })
    expect(slot()).toBe('caretLeft')
    fireEvent.mouseDown(pill(), { clientX: 150 })
    expect(slot()).toBe('selected')
  })

  it('follows a link that sits beside ordinary text', () => {
    // "Barbara tem nodes dentro" — a link plus trailing words, a pill only
    // because the block is cloned.
    const { onLinkMouseDown } = renderPill({
      content: '[[id:87ef6c69-b5fb-4cec-8875-ad3b1d94d36f][Barbara]] tem nodes dentro',
    })
    fireEvent.mouseDown(link(), { detail: 1 })
    vi.advanceTimersByTime(GRACE)
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })
})

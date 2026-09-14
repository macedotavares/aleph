// A link inside a clone pill is still a link.
//
// A row renders as a `PillWidget` rather than an editor when its block has
// more than one rendering — that is, when it is a clone. The widget owned
// mousedown outright to drive its three caret slots, so a click on an
// `[[id:…]]` link inside it never reached the link handler: the pill filled
// solid with the accent and the app went nowhere. Both rows reported were
// clones, which is what they had in common.
//
// Clicking a link has one meaning everywhere in the app, and a clone's
// content is still content.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { PillWidget } from './PillWidget.js'

const LINK = '[[id:72a2170a-96da-41d5-8fa6-75075fe35014][isto vai ser um clone]]'

function renderPill(props: Partial<Parameters<typeof PillWidget>[0]> = {}) {
  const onLinkMouseDown = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
  const onDetach = vi.fn()
  const utils = render(
    <PillWidget
      content={LINK}
      blockId="b1"
      onDetach={onDetach}
      // Supplying this is what makes the pill editable rather than read-only,
      // which is the shape an outline clone row actually renders with. A
      // read-only pill answers every click with `selected`, so without it the
      // caret slots below would never move and the tests would say nothing.
      onAddText={vi.fn()}
      onLinkMouseDown={onLinkMouseDown}
      {...props}
    />,
  )
  return { ...utils, onLinkMouseDown }
}

const slot = (): string | null =>
  document.querySelector('.pill-widget')?.getAttribute('data-slot') ?? null

/**
 * Give the pill a real box so the caret-slot arithmetic works.
 *
 * jsdom measures everything as zero, so without this every click lands
 * "inside" the pill and the three slots collapse into one — which would make
 * the test below pass for the wrong reason.
 */
function measurePill(left: number, right: number): void {
  const pill = document.querySelector('.clone-pill') as HTMLElement
  pill.getBoundingClientRect = () =>
    ({ left, right, top: 0, bottom: 20, width: right - left, height: 20, x: left, y: 0 }) as DOMRect
}

describe('clicking inside a clone pill', () => {
  it('renders the link, so there is something to click', () => {
    renderPill()
    const link = document.querySelector('.inline-link')
    expect(link).not.toBeNull()
    expect(link?.textContent).toBe('isto vai ser um clone')
  })

  it('hands a click on the link to the link handler', () => {
    const { onLinkMouseDown } = renderPill()
    fireEvent.mouseDown(document.querySelector('.inline-link') as Element)
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })

  it('leaves the caret slot alone when the link claims the click', () => {
    // The reported symptom: the pill took the click for itself and filled
    // solid with the accent. Parking it at caretLeft first makes the
    // difference observable — the handler must not drag it to `selected`.
    renderPill()
    measurePill(100, 200)
    fireEvent.mouseDown(document.querySelector('.clone-pill') as Element, { clientX: 50 })
    expect(slot()).toBe('caretLeft')
    fireEvent.mouseDown(document.querySelector('.inline-link') as Element, { clientX: 150 })
    expect(slot()).toBe('caretLeft')
  })

  it('still selects the pill when the click misses the link', () => {
    // The caret-slot model has to survive: a clone is an atom you can select,
    // and only a click ON a link is a navigation.
    const { onLinkMouseDown } = renderPill()
    measurePill(100, 200)
    fireEvent.mouseDown(document.querySelector('.clone-pill') as Element, { clientX: 50 })
    expect(slot()).toBe('caretLeft')
    // A click inside the pill but not on the link selects it, as before.
    const pill = document.querySelector('.clone-pill') as HTMLElement
    const bare = pill.querySelector('.inline-link')?.nextSibling
    fireEvent.mouseDown((bare as Element) ?? pill, { clientX: 150 })
    expect(onLinkMouseDown).not.toHaveBeenCalled()
    expect(slot()).toBe('selected')
  })

  it('selects as before on a pill with no link in it', () => {
    renderPill({ content: 'Varatojo' })
    measurePill(100, 200)
    expect(document.querySelector('.inline-link')).toBeNull()
    fireEvent.mouseDown(document.querySelector('.clone-pill') as Element, { clientX: 50 })
    expect(slot()).toBe('caretLeft')
    fireEvent.mouseDown(document.querySelector('.clone-pill') as Element, { clientX: 150 })
    expect(slot()).toBe('selected')
  })

  it('leaves the pill usable when no link handler was supplied', () => {
    // Property-key pills and other read-only hosts pass none; they must not
    // start throwing because the prop is optional.
    render(<PillWidget content={LINK} blockId="b2" onDetach={vi.fn()} onAddText={vi.fn()} />)
    measurePill(100, 200)
    fireEvent.mouseDown(document.querySelector('.inline-link') as Element, { clientX: 150 })
    expect(slot()).toBe('selected')
  })

  it('follows the link from a read-only pill too', () => {
    // The read-only variant (a clone pill whose typing is suppressed) answers
    // every click with `selected` and returns early. The link check has to sit
    // in front of that, or those rows keep the old behaviour.
    const onLinkMouseDown = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    render(
      <PillWidget content={LINK} blockId="b3" onDetach={vi.fn()} onLinkMouseDown={onLinkMouseDown} />,
    )
    fireEvent.mouseDown(document.querySelector('.inline-link') as Element)
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
  })

  it('follows a link that sits beside ordinary text', () => {
    // "Barbara tem nodes dentro" — a link plus trailing words, which is a
    // pill only because the block is cloned.
    const { onLinkMouseDown } = renderPill({
      content: '[[id:87ef6c69-b5fb-4cec-8875-ad3b1d94d36f][Barbara]] tem nodes dentro',
    })
    measurePill(100, 200)
    fireEvent.mouseDown(document.querySelector('.clone-pill') as Element, { clientX: 50 })
    fireEvent.mouseDown(document.querySelector('.inline-link') as Element, { clientX: 150 })
    expect(onLinkMouseDown).toHaveBeenCalledTimes(1)
    expect(slot()).toBe('caretLeft')
  })
})

// The popover closing rule (design-system D49): a press outside, Escape, or
// another popover opening closes a popover, through the one `onDismiss`
// that a popover holding typed text saves it in. The calendar used to listen
// in the bubble phase, so a press on anything that stopped propagation (a
// row's ×, a note) left it open (TASKS.md, 2026-09-30).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { useDismiss, type DismissOptions } from './useDismiss.js'

function Popover({
  label,
  onDismiss,
  options,
}: {
  label: string
  onDismiss: () => void
  options?: DismissOptions
}) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, onDismiss, options)
  return (
    <div ref={ref} data-testid={label} style={{ overflow: 'auto' }}>
      <button type="button">inside {label}</button>
    </div>
  )
}

/** A trigger that toggles its popover, as every menu button does. */
function Toggle({ onDismiss }: { onDismiss?: () => void }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button type="button" ref={triggerRef} onClick={() => { setOpen((o) => !o) }}>
        trigger
      </button>
      {open && (
        <Popover
          label="menu"
          onDismiss={() => {
            onDismiss?.()
            setOpen(false)
          }}
          options={{ trigger: triggerRef }}
        />
      )}
    </>
  )
}

/** A full press, as a pointer produces it. */
function press(el: Element): void {
  fireEvent.mouseDown(el)
  fireEvent.mouseUp(el)
  fireEvent.click(el)
}

afterEach(cleanup)

describe('useDismiss', () => {
  it('closes on a press outside, and not on one inside', () => {
    const onDismiss = vi.fn()
    render(
      <>
        <Popover label="a" onDismiss={onDismiss} />
        <p>page</p>
      </>,
    )
    press(screen.getByText('inside a'))
    expect(onDismiss).not.toHaveBeenCalled()
    press(screen.getByText('page'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('hears a press on something that stops it from propagating', () => {
    const onDismiss = vi.fn()
    render(
      <>
        <Popover label="a" onDismiss={onDismiss} />
        <button type="button" onMouseDown={(e) => { e.stopPropagation() }}>
          remove
        </button>
      </>,
    )
    press(screen.getByText('remove'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('closes on Escape, through onEscape when there is one', () => {
    const onDismiss = vi.fn()
    const onEscape = vi.fn()
    render(<Popover label="a" onDismiss={onDismiss} options={{ onEscape }} />)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onEscape).toHaveBeenCalledTimes(1)
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('leaves an Escape that ends a composition to the input method', () => {
    const onDismiss = vi.fn()
    render(<Popover label="a" onDismiss={onDismiss} />)
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true })
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('closes on a press on its trigger, which does not open it again', () => {
    const onDismiss = vi.fn()
    render(<Toggle onDismiss={onDismiss} />)
    press(screen.getByText('trigger'))
    expect(screen.queryByTestId('menu')).not.toBeNull()
    press(screen.getByText('trigger'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('menu')).toBeNull()
  })

  it('lets a click elsewhere through after a press on the trigger was dragged off it', async () => {
    const onPage = vi.fn()
    render(
      <>
        <Toggle />
        <button type="button" onClick={onPage}>
          page
        </button>
      </>,
    )
    press(screen.getByText('trigger'))
    fireEvent.mouseDown(screen.getByText('trigger'))
    fireEvent.mouseUp(document.body)
    await new Promise((r) => setTimeout(r, 0))
    press(screen.getByText('page'))
    expect(onPage).toHaveBeenCalledTimes(1)
    // And the trigger opens it again on the next press.
    press(screen.getByText('trigger'))
    expect(screen.queryByTestId('menu')).not.toBeNull()
  })

  it('keeps one popover open at a time, closing the other through its onDismiss', () => {
    const first = vi.fn()
    const { rerender } = render(<Popover label="a" onDismiss={first} />)
    rerender(
      <>
        <Popover label="a" onDismiss={first} />
        <Popover label="b" onDismiss={() => {}} />
      </>,
    )
    expect(first).toHaveBeenCalledTimes(1)
  })

  describe('a popover opened from inside another', () => {
    /** View… holding a dropdown whose picker is drawn elsewhere, as a portal draws it. */
    function Nested({ onPanel, onPicker }: { onPanel: () => void; onPicker: () => void }) {
      const panelRef = useRef<HTMLDivElement>(null)
      const dropdownRef = useRef<HTMLButtonElement>(null)
      const [open, setOpen] = useState(false)
      useDismiss(panelRef, onPanel)
      return (
        <>
          <div ref={panelRef}>
            <button type="button" ref={dropdownRef} onClick={() => { setOpen((o) => !o) }}>
              dropdown
            </button>
            <p>panel</p>
          </div>
          {open && (
            <Popover
              label="picker"
              onDismiss={() => {
                onPicker()
                setOpen(false)
              }}
              options={{ trigger: dropdownRef }}
            />
          )}
          <p>page</p>
        </>
      )
    }

    function opened() {
      const onPanel = vi.fn()
      const onPicker = vi.fn()
      render(<Nested onPanel={onPanel} onPicker={onPicker} />)
      press(screen.getByText('dropdown'))
      return { onPanel, onPicker, picker: () => screen.queryByTestId('picker') }
    }

    it('leaves the other open, and a press in it is inside the other', () => {
      const { onPanel, onPicker, picker } = opened()
      expect(picker()).not.toBeNull()
      press(screen.getByText('inside picker'))
      expect(onPanel).not.toHaveBeenCalled()
      expect(onPicker).not.toHaveBeenCalled()
    })

    it('closes alone on a press in the other, on its trigger and on Escape', () => {
      const { onPanel, onPicker, picker } = opened()
      press(screen.getByText('panel'))
      expect(picker()).toBeNull()
      press(screen.getByText('dropdown'))
      press(screen.getByText('dropdown'))
      expect(picker()).toBeNull()
      press(screen.getByText('dropdown'))
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(picker()).toBeNull()
      expect(onPicker).toHaveBeenCalledTimes(3)
      expect(onPanel).not.toHaveBeenCalled()
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(onPanel).toHaveBeenCalledTimes(1)
    })

    it('closes with the other on a press outside both', () => {
      const { onPanel, onPicker } = opened()
      press(screen.getByText('page'))
      expect(onPicker).toHaveBeenCalledTimes(1)
      expect(onPanel).toHaveBeenCalledTimes(1)
    })

    it('closes with the other when a popover opens from elsewhere', () => {
      const { onPanel, onPicker } = opened()
      render(<Popover label="menu" onDismiss={() => {}} />)
      expect(onPicker).toHaveBeenCalledTimes(1)
      expect(onPanel).toHaveBeenCalledTimes(1)
    })
  })

  it('marks the document while one is open, so the drag regions take clicks', () => {
    const { unmount } = render(<Popover label="a" onDismiss={() => {}} />)
    expect(document.documentElement.dataset.popoverOpen).toBe('')
    unmount()
    expect(document.documentElement.dataset.popoverOpen).toBeUndefined()
  })

  it('closes on a scroll outside it when placed at fixed coordinates, and not on its own', () => {
    const onDismiss = vi.fn()
    render(<Popover label="a" onDismiss={onDismiss} options={{ closeOnScroll: true }} />)
    fireEvent.scroll(screen.getByTestId('a'))
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.scroll(window)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})

// The page's View options state (design-system D147): open for one page,
// shut when the page changes, Esc closing them unless something took the
// press first, focus going in on a key or a menu and back to the button. In
// writing mode, which has no button: options left open are out of sight, View…
// shows them, Escape is theirs before the mode's, and a press elsewhere closes
// them with the caret back where it was.

import { act, fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageViewOptionsProvider, usePageViewOptions } from './PageViewOptions.js'
import { WritingModeProvider } from './WritingModeContext.js'

let api: ReturnType<typeof usePageViewOptions>

function Consumer() {
  api = usePageViewOptions()
  return (
    <div>
      <button type="button" className="page-view-button" aria-controls={api.regionId}>
        View
      </button>
      {api.open && (
        <div ref={api.regionRef} id={api.regionId} data-testid="card">
          <button type="button" aria-label="Sort by" />
        </div>
      )}
    </div>
  )
}

function mount(pageId: string) {
  const tree = (id: string) => (
    <PageViewOptionsProvider pageId={id}>
      <Consumer />
    </PageViewOptionsProvider>
  )
  const view = render(tree(pageId))
  return {
    ...view,
    goTo: (id: string) => {
      view.rerender(tree(id))
    },
  }
}

describe('PageViewOptionsProvider', () => {
  it('toggle opens and closes the options', () => {
    const { queryByTestId } = mount('a')
    expect(queryByTestId('card')).toBeNull()
    act(() => {
      api.toggle(false)
    })
    expect(queryByTestId('card')).not.toBeNull()
    act(() => {
      api.toggle(false)
    })
    expect(queryByTestId('card')).toBeNull()
  })

  it('a new page closes them, and coming back finds them closed', () => {
    const { queryByTestId, goTo } = mount('a')
    act(() => {
      api.toggle(false)
    })
    expect(queryByTestId('card')).not.toBeNull()
    goTo('b')
    expect(queryByTestId('card')).toBeNull()
    goTo('a')
    expect(queryByTestId('card')).toBeNull()
  })

  it('Escape closes them, unless something took the press first', () => {
    const { queryByTestId } = mount('a')
    act(() => {
      api.toggle(false)
    })
    const taken = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    taken.preventDefault()
    act(() => {
      window.dispatchEvent(taken)
    })
    expect(queryByTestId('card')).not.toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(queryByTestId('card')).toBeNull()
  })

  it('a key press opens them and takeFocus focuses the first control', () => {
    const { getByLabelText } = mount('a')
    act(() => {
      api.toggle(true)
    })
    act(() => {
      api.takeFocus()
    })
    expect(document.activeElement).toBe(getByLabelText('Sort by'))
  })

  it('a pointer press leaves focus where it was', () => {
    const { getByLabelText } = mount('a')
    act(() => {
      api.toggle(false)
    })
    act(() => {
      api.takeFocus()
    })
    expect(document.activeElement).not.toBe(getByLabelText('Sort by'))
  })

  it('closing with a control focused gives focus to the button', () => {
    const { getByLabelText, getByRole } = mount('a')
    act(() => {
      api.toggle(true)
    })
    act(() => {
      api.takeFocus()
    })
    expect(document.activeElement).toBe(getByLabelText('Sort by'))
    act(() => {
      api.close()
    })
    expect(document.activeElement).toBe(getByRole('button', { name: 'View' }))
  })

  it('show while open focuses the first control', () => {
    const { getByLabelText } = mount('a')
    act(() => {
      api.toggle(false)
    })
    act(() => {
      api.show()
    })
    expect(document.activeElement).toBe(getByLabelText('Sort by'))
  })

  describe('in writing mode', () => {
    function Page({ writing }: { writing: boolean }) {
      return (
        <WritingModeProvider value={{ on: writing, set: () => {} }}>
          <PageViewOptionsProvider pageId="a">
            <main className="app-main">
              {/* jsdom has no isContentEditable: the title says it is one. */}
              <div
                className="hoist-title"
                contentEditable="true"
                suppressContentEditableWarning
                tabIndex={0}
                ref={(el) => {
                  if (el) Object.defineProperty(el, 'isContentEditable', { value: true, configurable: true })
                }}
              >
                Harbour
              </div>
              <ModeCard />
              <p data-testid="room">room</p>
            </main>
          </PageViewOptionsProvider>
        </WritingModeProvider>
      )
    }
    function ModeCard() {
      api = usePageViewOptions()
      return api.open ? (
        <div ref={api.regionRef} data-testid="card">
          <button type="button" aria-label="Sort by" />
        </div>
      ) : null
    }
    const title = (view: { getByText: (t: string) => HTMLElement }) => view.getByText('Harbour')
    const askFromTitle = (view: { getByText: (t: string) => HTMLElement }) => {
      title(view).focus()
      window.getSelection()?.collapse(title(view).firstChild, 3)
      act(() => {
        api.show()
      })
      act(() => {
        api.takeFocus()
      })
    }

    it('keeps options left open out of sight until it ends', () => {
      const view = render(<Page writing={false} />)
      act(() => {
        api.toggle(false)
      })
      view.rerender(<Page writing />)
      expect(view.queryByTestId('card')).toBeNull()
      view.rerender(<Page writing={false} />)
      expect(view.queryByTestId('card')).not.toBeNull()
    })

    it('shows them when asked, and keeps them as the mode ends', () => {
      const view = render(<Page writing />)
      askFromTitle(view)
      expect(document.activeElement).toBe(view.getByLabelText('Sort by'))
      view.rerender(<Page writing={false} />)
      expect(view.queryByTestId('card')).not.toBeNull()
    })

    it('takes Escape before the mode hears it, and gives the caret back', () => {
      const view = render(<Page writing />)
      // The mode's own listener, on the window, leaves on an Escape nothing took.
      let left = false
      const mode = (e: KeyboardEvent) => {
        if (!e.defaultPrevented) left = true
      }
      window.addEventListener('keydown', mode)
      askFromTitle(view)
      fireEvent.keyDown(view.getByLabelText('Sort by'), { key: 'Escape' })
      window.removeEventListener('keydown', mode)
      expect(left).toBe(false)
      expect(view.queryByTestId('card')).toBeNull()
      expect(document.activeElement).toBe(title(view))
      expect(window.getSelection()?.focusOffset).toBe(3)
    })

    it('a press elsewhere closes them, and one inside them does not', () => {
      const view = render(<Page writing />)
      askFromTitle(view)
      fireEvent.mouseDown(view.getByLabelText('Sort by'))
      fireEvent.mouseUp(view.getByLabelText('Sort by'))
      expect(view.queryByTestId('card')).not.toBeNull()
      // A press on the page's room blurs what had the focus.
      act(() => {
        view.getByLabelText('Sort by').blur()
      })
      fireEvent.mouseDown(view.getByTestId('room'))
      fireEvent.mouseUp(view.getByTestId('room'))
      expect(view.queryByTestId('card')).toBeNull()
      expect(document.activeElement).toBe(title(view))
    })
  })

  it('reading it outside a provider throws', () => {
    expect(() => render(<Consumer />)).toThrow("the page's View options are read inside a page")
  })
})

// The page's View options state (design-system D147): open for one page,
// shut when the page changes, Esc closing them unless something took the
// press first, focus going in on a key or a menu and back to the button.

import { act, fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageViewOptionsProvider, usePageViewOptions } from './PageViewOptions.js'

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
          <select aria-label="Sort by" />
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

  it('reading it outside a provider throws', () => {
    expect(() => render(<Consumer />)).toThrow("the page's View options are read inside a page")
  })
})

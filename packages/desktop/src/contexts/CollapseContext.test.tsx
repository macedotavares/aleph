// A collapse renders its row (EA6, docs/plans/ea6-every-write-says-what-it-changed.md
// §4): a row reads its own key, and a change notifies the keys it changed,
// so opening one row renders that row and no other.

import { describe, expect, it } from 'vitest'
import { act, render } from '@testing-library/react'
import { CollapseProvider, useCollapseContext, useCollapsed, useCollapsedKeys } from './CollapseContext.js'

describe('the collapse store', () => {
  it('renders the row whose key changed, and no other', () => {
    const renders: Record<string, number> = {}
    let commands: ReturnType<typeof useCollapseContext> | null = null
    function Row({ id }: { id: string }) {
      const collapsed = useCollapsed(id)
      renders[id] = (renders[id] ?? 0) + 1
      return <span data-id={id}>{collapsed ? 'closed' : 'open'}</span>
    }
    function Commands() {
      commands = useCollapseContext()
      return null
    }
    const view = render(
      <CollapseProvider storageKey={null} defaultCollapsed>
        <Commands />
        <Row id="a" />
        <Row id="b" />
      </CollapseProvider>,
    )
    const first = commands
    expect(renders).toEqual({ a: 1, b: 1 })
    act(() => commands!.toggleCollapsed('a'))
    expect(view.container.querySelector('[data-id="a"]')!.textContent).toBe('open')
    expect(renders).toEqual({ a: 2, b: 1 })
    // Many at once, one render each of the rows they changed.
    act(() => commands!.setManyCollapsed([{ key: 'a', collapsed: true }, { key: 'b', collapsed: false }]))
    expect(renders).toEqual({ a: 3, b: 2 })
    // Nothing changed, nothing renders; and the commands keep one identity.
    act(() => commands!.ensureExpanded('b'))
    expect(renders).toEqual({ a: 3, b: 2 })
    expect(commands).toBe(first)
  })

  it('renders a row that reads several keys when one of them changes', () => {
    let renders = 0
    let toggle: (key: string) => void = () => {}
    function Figures() {
      useCollapsedKeys(['figure:p:a.png', 'figure:p:b.pdf'])
      toggle = useCollapseContext().toggleCollapsed
      renders++
      return null
    }
    render(
      <CollapseProvider storageKey={null}>
        <Figures />
      </CollapseProvider>,
    )
    expect(renders).toBe(1)
    act(() => toggle('figure:p:b.pdf'))
    expect(renders).toBe(2)
    act(() => toggle('another'))
    expect(renders).toBe(2)
  })
})

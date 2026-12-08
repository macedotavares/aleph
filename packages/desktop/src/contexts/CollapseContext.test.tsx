// A collapse renders its row (EA6, docs/plans/ea6-every-write-says-what-it-changed.md
// §4): a row reads its own key, and a change notifies the keys it changed,
// so opening one row renders that row and no other.

import { afterEach, describe, expect, it } from 'vitest'
import { act, render } from '@testing-library/react'
import { CollapseProvider, useCollapseContext, useCollapsed, useCollapsedKeys } from './CollapseContext.js'
import { present } from '@aleph/shared'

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
    act(() => { present(commands).toggleCollapsed('a') })
    expect(present(view.container.querySelector('[data-id="a"]')).textContent).toBe('open')
    expect(renders).toEqual({ a: 2, b: 1 })
    // Many at once, one render each of the rows they changed.
    act(() => { present(commands).setManyCollapsed([{ key: 'a', collapsed: true }, { key: 'b', collapsed: false }]) })
    expect(renders).toEqual({ a: 3, b: 2 })
    // Nothing changed, nothing renders; and the commands keep one identity.
    act(() => { present(commands).ensureExpanded('b') })
    expect(renders).toEqual({ a: 3, b: 2 })
    expect(commands).toBe(first)
  })

  it('opens a portal’s node and leaves every row under it closed', () => {
    // Aleph's portal opened all 17,746 rows under it and hung for 46 s
    // (2026-11-19): the portal runs defaultCollapsed, its node's key open.
    function Row({ id }: { id: string }) {
      return <span data-id={id}>{useCollapsed(id) ? 'closed' : 'open'}</span>
    }
    const view = render(
      <CollapseProvider storageKey={null} defaultCollapsed>
        <Row id="portal:host:node" />
        <Row id="child" />
        <Row id="cycle:portal:host:node" />
      </CollapseProvider>,
    )
    const state = (id: string) => present(view.container.querySelector(`[data-id="${id}"]`)).textContent
    expect(state('portal:host:node')).toBe('open')
    expect(state('child')).toBe('closed')
    expect(state('cycle:portal:host:node')).toBe('closed')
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
    act(() => { toggle('figure:p:b.pdf') })
    expect(renders).toBe(2)
    act(() => { toggle('another') })
    expect(renders).toBe(2)
  })
})

describe('the collapsed rows kept between mounts', () => {
  const KEY = 'aleph:test-collapse-kept'
  afterEach(() => {
    localStorage.removeItem(KEY)
  })

  function mountKept(commands: { current: ReturnType<typeof useCollapseContext> | null }) {
    function Commands() {
      commands.current = useCollapseContext()
      return null
    }
    return render(
      <CollapseProvider storageKey={KEY}>
        <Commands />
      </CollapseProvider>,
    )
  }

  it('writes a toggle to the storage key and reads it back in a provider mounted later', () => {
    const first = { current: null as ReturnType<typeof useCollapseContext> | null }
    const view = mountKept(first)
    act(() => first.current?.toggleCollapsed('row-1'))
    expect(JSON.parse(localStorage.getItem(KEY) ?? '[]')).toEqual(['row-1'])
    view.unmount()
    const second = { current: null as ReturnType<typeof useCollapseContext> | null }
    mountKept(second)
    expect(second.current?.isCollapsed('row-1')).toBe(true)
    expect(second.current?.isCollapsed('row-2')).toBe(false)
  })

  it('keeps open rows when the view starts collapsed, and lists them for Collapse All', () => {
    function Open() {
      const c = useCollapseContext()
      return <span data-testid="open">{c.openKeys().join(',')}</span>
    }
    const commands = { current: null as ReturnType<typeof useCollapseContext> | null }
    function Commands() {
      commands.current = useCollapseContext()
      return null
    }
    const view = render(
      <CollapseProvider storageKey={KEY} defaultCollapsed>
        <Commands />
        <Open />
      </CollapseProvider>,
    )
    act(() => commands.current?.ensureExpanded('row-1'))
    expect(JSON.parse(localStorage.getItem(KEY) ?? '[]')).toEqual(['row-1'])
    view.unmount()
    const again = render(
      <CollapseProvider storageKey={KEY} defaultCollapsed>
        <Open />
      </CollapseProvider>,
    )
    expect(again.getByTestId('open').textContent).toBe('row-1')
  })

  it('lists no open key when the view starts open, whose stored keys are the closed ones', () => {
    const commands = { current: null as ReturnType<typeof useCollapseContext> | null }
    mountKept(commands)
    act(() => commands.current?.toggleCollapsed('row-1'))
    expect(commands.current?.openKeys()).toEqual([])
  })

  it('starts over from an empty set when the stored text is unreadable', () => {
    localStorage.setItem(KEY, '{not json')
    const commands = { current: null as ReturnType<typeof useCollapseContext> | null }
    mountKept(commands)
    expect(commands.current?.isCollapsed('row-1')).toBe(false)
  })
})


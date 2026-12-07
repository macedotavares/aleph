import { describe, expect, it } from 'vitest'
import type { AppView } from '../contexts/NavigationContext.js'
import { NO_TABS, dropTab, orderTabs, putTab, showTab, type SideTab, type SideTabs } from './side-tabs.js'
import { present } from '@aleph/shared'

// The side pane's tab list (side-pane-tabs, docs/plans/side-pane-tabs.md):
// the rules alone, with no DOM.

const view = (id: string): AppView => ({ type: 'block', blockId: id, hoistStack: [], pathFrom: 0 }) as unknown as AppView
const page = (key = 1, id = 'p'): SideTab => ({ kind: 'view', id: 'page', key, view: view(id) })
const map = (key = 2, id = 'm'): SideTab => ({ kind: 'view', id: 'map', key, view: view(id) })
const connect = (key = 3): SideTab => ({ kind: 'tool', id: 'connect', key, tool: { kind: 'connect', from: 'c' } })
const ids = (s: SideTabs) => s.tabs.map((t) => t.id)

describe('side tabs', () => {
  it('putTab into nothing gives one tab, active', () => {
    const s = putTab(NO_TABS, page())
    expect(ids(s)).toEqual(['page'])
    expect(s.activeId).toBe('page')
    expect(s.recent).toEqual(['page'])
  })

  it('a second putTab adds the tab at the end, makes it active and keeps recent in order', () => {
    const s = putTab(putTab(NO_TABS, page()), map())
    expect(ids(s)).toEqual(['page', 'map'])
    expect(s.activeId).toBe('map')
    expect(s.recent).toEqual(['page', 'map'])
  })

  it('putTab with an existing id keeps its index, takes the new key and view, and comes in front', () => {
    let s = putTab(putTab(putTab(NO_TABS, page(1, 'a')), map()), connect())
    s = putTab(s, page(9, 'b'))
    expect(ids(s)).toEqual(['page', 'map', 'connect'])
    expect(s.activeId).toBe('page')
    const first = present(s.tabs[0])
    expect(first.key).toBe(9)
    expect(first.kind === 'view' ? first.view : null).toEqual(view('b'))
    expect(s.recent).toEqual(['map', 'connect', 'page'])
  })

  it('closing the tab in front shows the one shown before it, not its left neighbour', () => {
    let s = putTab(putTab(putTab(NO_TABS, page()), map()), connect())
    s = showTab(s, 'page')
    s = showTab(s, 'connect')
    s = dropTab(s, 'connect')
    expect(s.activeId).toBe('page')
    expect(ids(s)).toEqual(['page', 'map'])
    expect(s.recent).toEqual(['map', 'page'])
  })

  it('dropping a tab behind keeps the one in front', () => {
    let s = putTab(putTab(putTab(NO_TABS, page()), map()), connect())
    s = dropTab(s, 'page')
    expect(s.activeId).toBe('connect')
    expect(ids(s)).toEqual(['map', 'connect'])
    expect(s.recent).toEqual(['map', 'connect'])
  })

  it('dropping the last tab gives the empty state', () => {
    const s = dropTab(putTab(NO_TABS, page()), 'page')
    expect(s).toEqual(NO_TABS)
    expect(s.activeId).toBeNull()
  })

  it('showTab and dropTab leave s alone for an absent id, and showTab for the one in front', () => {
    const s = putTab(putTab(NO_TABS, page()), map())
    expect(showTab(s, 'connect')).toBe(s)
    expect(showTab(s, 'map')).toBe(s)
    expect(dropTab(s, 'connect')).toBe(s)
  })

  it('orderTabs with a missing or extra id returns s', () => {
    const s = putTab(putTab(NO_TABS, page()), map())
    expect(orderTabs(s, ['page'])).toBe(s)
    expect(orderTabs(s, ['page', 'map', 'connect'])).toBe(s)
    expect(orderTabs(s, ['page', 'page'])).toBe(s)
    const moved = orderTabs(s, ['map', 'page'])
    expect(ids(moved)).toEqual(['map', 'page'])
    expect(moved.activeId).toBe('map')
    expect(moved.recent).toEqual(s.recent)
  })
})

// The tab a node laid out as tabs shows (docs/plans/page-layouts.md): kept on
// this computer, the first when none is kept or the kept one has gone.
import { beforeEach, describe, expect, it } from 'vitest'
import { forgetTabs, keepTab, keptTab, shownTab } from './chosen-tab.js'

const tabs = ['a', 'b', 'c'].map((id) => ({ block: { id } }))

describe('the chosen tab', () => {
  beforeEach(() => {
    localStorage.clear()
    forgetTabs()
  })

  it('shows the kept tab while it is there, else the first, and none in an empty strip', () => {
    expect(shownTab(tabs, null)?.block.id).toBe('a')
    expect(shownTab(tabs, 'b')?.block.id).toBe('b')
    expect(shownTab(tabs, 'gone')?.block.id).toBe('a')
    expect(shownTab([], 'b')).toBeNull()
  })

  it('is kept per node across a reload of the store', () => {
    keepTab('node-1', 'b')
    keepTab('node-2', 'c')
    forgetTabs()
    expect(keptTab('node-1')).toBe('b')
    expect(keptTab('node-2')).toBe('c')
    expect(keptTab('node-3')).toBeNull()
  })

  it('keeps no choice from unreadable storage', () => {
    localStorage.setItem('aleph:chosen-tabs', '{not json')
    expect(keptTab('node-1')).toBeNull()
  })
})

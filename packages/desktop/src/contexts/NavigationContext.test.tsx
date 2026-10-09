// The path is the way you came (docs/plans/library-out-of-paths.md, §1): a
// jump opens a page with no path, marks no section when it lands in the
// Library or Pinned, and no section remembers it, so the sidebar's
// Library still opens the Library after a link opened a tagged node.

import { describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
  type WalkReport,
} from '@aleph/shared'

// The walk log's reports, caught here (TR2, docs/plans/trails.md).
const reports = vi.hoisted(() => [] as WalkReport[])
vi.mock('../services/walks.js', () => ({ reportWalk: (r: WalkReport) => { reports.push(r) } }))
import { NavigationProvider, jumpPathFrom, seenPathFrom, useNavigationContext } from './NavigationContext.js'

type Nav = ReturnType<typeof useNavigationContext>

function mount(): { nav: () => Nav } {
  let current: Nav | null = null
  function Probe() {
    current = useNavigationContext()
    return null
  }
  render(
    <NavigationProvider>
      <Probe />
    </NavigationProvider>,
  )
  return { nav: () => current! }
}

describe('jumpPathFrom', () => {
  it('shows no path for a node anywhere in the outline', () => {
    expect(jumpPathFrom([LIBRARY_BLOCK_ID])).toBe(1)
    expect(jumpPathFrom([HOME_BLOCK_ID, 'people'])).toBe(2)
    expect(jumpPathFrom([DAYS_BLOCK_ID, 'y', 'm', 'd'])).toBe(4)
    expect(jumpPathFrom([FAVORITES_BLOCK_ID])).toBe(1)
  })

  it("keeps the frame of a year, a month or a day, and of a tag's or a property's page", () => {
    expect(jumpPathFrom([DAYS_BLOCK_ID, 'y', 'm'])).toBe(0)
    expect(jumpPathFrom([DAYS_BLOCK_ID])).toBe(0)
    expect(jumpPathFrom([TAGS_BLOCK_ID])).toBe(0)
    expect(jumpPathFrom([PROPERTIES_BLOCK_ID])).toBe(0)
    expect(jumpPathFrom([TAGS_BLOCK_ID, 'tag', 'fields'])).toBe(3)
  })
})

describe('seenPathFrom', () => {
  it("starts a path you saw past a Library or Pinned at its head: you didn't come through them", () => {
    expect(seenPathFrom([LIBRARY_BLOCK_ID, 'zeferino'])).toBe(1)
    expect(seenPathFrom([FAVORITES_BLOCK_ID, 'x'])).toBe(1)
    expect(seenPathFrom([HOME_BLOCK_ID, 'people'])).toBe(0)
  })
})

describe('a jump', () => {
  it('into the Library marks no section, and the Library still opens the Library', () => {
    const { nav } = mount()
    act(() => nav().navigateToSection('library'))
    expect(nav().activeSection).toBe('library')
    act(() => nav().navigateToSection('home'))
    // A link opens José, filed in the Library.
    act(() => nav().navigateToBlock('jose', [LIBRARY_BLOCK_ID], 1, 'link'))
    expect(nav().activeSection).toBeNull()
    act(() => nav().navigateToSection('library'))
    expect(nav().view).toEqual({ type: 'section', section: 'library' })
  })

  it('the Library returns to the page walked to from it', () => {
    // A page walked to from the Library has a "Library" crumb back to the
    // list, so the Library returns there, as Home does (2026-10-06).
    const { nav } = mount()
    act(() => nav().navigateToBlock('solaris', [LIBRARY_BLOCK_ID], 0, 'link'))
    act(() => nav().navigateToSection('home'))
    act(() => nav().navigateToSection('library'))
    expect(nav().view).toMatchObject({ type: 'block', blockId: 'solaris', pathFrom: 0 })
  })

  it('into Pinned marks no section', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('tarefas', [FAVORITES_BLOCK_ID], 1, 'link'))
    expect(nav().activeSection).toBeNull()
  })

  it('into Home marks Home, and Home keeps returning to where you walked', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('projects', [HOME_BLOCK_ID], 0, 'hoist'))
    act(() => nav().navigateToSection('calendar'))
    act(() => nav().navigateToBlock('aleph', [HOME_BLOCK_ID, 'projects'], 2, 'link'))
    expect(nav().activeSection).toBe('home')
    act(() => nav().navigateToSection('calendar'))
    act(() => nav().navigateToSection('home'))
    expect(nav().view).toMatchObject({ type: 'block', blockId: 'projects', pathFrom: 0 })
  })

  it('to the page on screen, walked to, is a view of its own', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('jose', [HOME_BLOCK_ID], 0, 'hoist'))
    act(() => nav().navigateToBlock('jose', [HOME_BLOCK_ID], 1, 'link'))
    expect(nav().view).toMatchObject({ blockId: 'jose', pathFrom: 1 })
    act(() => nav().navigateBack())
    expect(nav().view).toMatchObject({ blockId: 'jose', pathFrom: 0 })
  })
})

describe('a walk', () => {
  it('from the Library page is in the Library, and the Library returns to it', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('x', [LIBRARY_BLOCK_ID], 0, 'hoist'))
    expect(nav().activeSection).toBe('library')
    act(() => nav().navigateToSection('home'))
    act(() => nav().navigateToSection('library'))
    expect(nav().view).toMatchObject({ type: 'block', blockId: 'x', pathFrom: 0 })
  })
})

describe('the walk log', () => {
  it('hears each view once, with the gesture that opened it', () => {
    reports.length = 0
    const { nav } = mount()
    act(() => nav().navigateToSection('home'))
    act(() => nav().navigateToBlock('projects', [HOME_BLOCK_ID], 0, 'hoist'))
    act(() => nav().navigateToBlock('projects', [HOME_BLOCK_ID], 0, 'hoist'))
    act(() => nav().navigateBack())
    act(() => nav().navigateForward())
    expect(reports.map(r => r.kind === 'view' && [r.via, r.block])).toEqual([
      ['launch', DAYS_BLOCK_ID],
      ['section', HOME_BLOCK_ID],
      ['hoist', 'projects'],
      ['back', HOME_BLOCK_ID],
      ['forward', 'projects'],
    ])
    expect(reports[2]).toMatchObject({ stack: [HOME_BLOCK_ID], pathFrom: 0 })
  })
})

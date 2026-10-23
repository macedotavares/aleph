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
  type ActivityReport,
} from '@aleph/shared'

// The activity log's reports, caught here.
const reports = vi.hoisted(() => [] as ActivityReport[])
vi.mock('../services/activity.js', () => ({ reportActivity: (r: ActivityReport) => { reports.push(r) } }))
import { NavigationProvider, jumpPathFrom, seenPathFrom, settledView, useNavigationContext } from './NavigationContext.js'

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

describe('settledView', () => {
  const page = (blockId: string, hoistStack: string[], pathFrom = hoistStack.length) =>
    ({ type: 'block', rootId: hoistStack[0]!, blockId, hoistStack, pathFrom }) as const

  it('leaves a view whose node is held as it is', () => {
    const view = page('note', [HOME_BLOCK_ID, 'people'])
    expect(settledView(view, new Set(['note', 'people', HOME_BLOCK_ID]))).toBe(view)
    expect(settledView({ type: 'section', section: 'tags' }, new Set())).toEqual({ type: 'section', section: 'tags' })
  })

  it('moves a view whose node is gone to the nearest place on its path still there', () => {
    expect(settledView(page('note', [HOME_BLOCK_ID, 'people', 'ana']), new Set([HOME_BLOCK_ID, 'people']))).toEqual(
      page('people', [HOME_BLOCK_ID], 1),
    )
    // A day gone from under its month: the month's page, Calendar › year.
    expect(settledView(page('day', [DAYS_BLOCK_ID, 'y', 'm'], 0), new Set([DAYS_BLOCK_ID, 'y', 'm']))).toEqual(
      page('m', [DAYS_BLOCK_ID, 'y'], 0),
    )
  })

  it("goes to the section's start when nothing on its path is there", () => {
    expect(settledView(page('note', [HOME_BLOCK_ID, 'people']), new Set([HOME_BLOCK_ID]))).toEqual({ type: 'section', section: 'home' })
    expect(settledView(page('tag', [TAGS_BLOCK_ID]), new Set())).toEqual({ type: 'section', section: 'tags' })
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

describe('the activity log', () => {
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

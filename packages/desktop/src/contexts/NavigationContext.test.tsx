// The trail is the way you came (docs/plans/library-out-of-paths.md, §1): a
// jump opens a page with no trail, marks no section when it lands in the
// Library or Pinned, and no section remembers it, so the profile menu's
// Library still opens the Library after a link opened a tagged node.

import { describe, expect, it } from 'vitest'
import { act, render } from '@testing-library/react'
import {
  DAYS_BLOCK_ID,
  FAVORITES_BLOCK_ID,
  HOME_BLOCK_ID,
  LIBRARY_BLOCK_ID,
  PROPERTIES_BLOCK_ID,
  TAGS_BLOCK_ID,
} from '@aleph/shared'
import { NavigationProvider, jumpTrailFrom, seenTrailFrom, useNavigationContext } from './NavigationContext.js'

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

describe('jumpTrailFrom', () => {
  it('shows no trail for a node anywhere in the outline', () => {
    expect(jumpTrailFrom([LIBRARY_BLOCK_ID])).toBe(1)
    expect(jumpTrailFrom([HOME_BLOCK_ID, 'people'])).toBe(2)
    expect(jumpTrailFrom([DAYS_BLOCK_ID, 'y', 'm', 'd'])).toBe(4)
    expect(jumpTrailFrom([FAVORITES_BLOCK_ID])).toBe(1)
  })

  it("keeps the frame of a year, a month or a day, and of a tag's or a property's page", () => {
    expect(jumpTrailFrom([DAYS_BLOCK_ID, 'y', 'm'])).toBe(0)
    expect(jumpTrailFrom([DAYS_BLOCK_ID])).toBe(0)
    expect(jumpTrailFrom([TAGS_BLOCK_ID])).toBe(0)
    expect(jumpTrailFrom([PROPERTIES_BLOCK_ID])).toBe(0)
    expect(jumpTrailFrom([TAGS_BLOCK_ID, 'tag', 'fields'])).toBe(3)
  })
})

describe('seenTrailFrom', () => {
  it("starts a path you saw past a Library or Pinned at its head: you didn't come through them", () => {
    expect(seenTrailFrom([LIBRARY_BLOCK_ID, 'zeferino'])).toBe(1)
    expect(seenTrailFrom([FAVORITES_BLOCK_ID, 'x'])).toBe(1)
    expect(seenTrailFrom([HOME_BLOCK_ID, 'people'])).toBe(0)
  })
})

describe('a jump', () => {
  it('into the Library marks no section, and the Library still opens the Library', () => {
    const { nav } = mount()
    act(() => nav().navigateToSection('library'))
    expect(nav().activeSection).toBe('library')
    act(() => nav().navigateToSection('home'))
    // A link opens José, filed in the Library.
    act(() => nav().navigateToBlock('jose', [LIBRARY_BLOCK_ID], 1))
    expect(nav().activeSection).toBeNull()
    act(() => nav().navigateToSection('library'))
    expect(nav().view).toEqual({ type: 'section', section: 'library' })
  })

  it('into Pinned marks no section', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('tarefas', [FAVORITES_BLOCK_ID], 1))
    expect(nav().activeSection).toBeNull()
  })

  it('into Home marks Home, and Home keeps returning to where you walked', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('projects', [HOME_BLOCK_ID]))
    act(() => nav().navigateToSection('calendar'))
    act(() => nav().navigateToBlock('aleph', [HOME_BLOCK_ID, 'projects'], 2))
    expect(nav().activeSection).toBe('home')
    act(() => nav().navigateToSection('calendar'))
    act(() => nav().navigateToSection('home'))
    expect(nav().view).toMatchObject({ type: 'block', blockId: 'projects', trailFrom: 0 })
  })

  it('to the page on screen, walked to, is a view of its own', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('jose', [HOME_BLOCK_ID]))
    act(() => nav().navigateToBlock('jose', [HOME_BLOCK_ID], 1))
    expect(nav().view).toMatchObject({ blockId: 'jose', trailFrom: 1 })
    act(() => nav().navigateBack())
    expect(nav().view).toMatchObject({ blockId: 'jose', trailFrom: 0 })
  })
})

describe('a walk', () => {
  it('from the Library page is in the Library, and the Library returns to it', () => {
    const { nav } = mount()
    act(() => nav().navigateToBlock('x', [LIBRARY_BLOCK_ID]))
    expect(nav().activeSection).toBe('library')
    act(() => nav().navigateToSection('home'))
    act(() => nav().navigateToSection('library'))
    expect(nav().view).toMatchObject({ type: 'block', blockId: 'x', trailFrom: 0 })
  })
})

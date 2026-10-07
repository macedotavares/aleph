// The profile menu: the Library and Schema, then Settings. Does it open,
// choose, dismiss, and stay usable from the keyboard. The theme preference
// moved into the Settings pane with the appearance controls
// (docs/plans/appearance-settings.md); its tests live in SettingsPane.test.
//
// The toggle case is the one worth writing down. `ContextMenu` dismisses on
// any outside mousedown, and the button that opened it is outside it, so a
// second press on the button lands as close-then-reopen and the menu appears
// stuck. Nothing about reading either file suggests it; it only shows up when
// the two are driven together.

import { describe, expect, it, beforeEach, vi } from 'vitest'
import { act, fireEvent, render as renderUi, screen } from '@testing-library/react'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import type { ReactElement } from 'react'
import { NavigationProvider, useNavigationContext } from '../contexts/NavigationContext.js'
import { ProfileMenu } from './ProfileMenu.js'

/** The section open, as the sidebar would light it. */
function ActiveSection() {
  return <output data-testid="active-section">{useNavigationContext().activeSection}</output>
}

function render(ui: ReactElement) {
  return renderUi(
    <NavigationProvider>
      {ui}
      <ActiveSection />
    </NavigationProvider>,
  )
}

/** A full press, as a pointer produces it. The mousedown is what matters. */
function press(el: Element): void {
  fireEvent.mouseDown(el)
  fireEvent.mouseUp(el)
  fireEvent.click(el)
}

const trigger = (): HTMLElement => screen.getByRole('button', { name: 'Profile and settings' })
const menu = (): HTMLElement | null => document.querySelector('[role="menu"]')
const items = (): HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
]

describe('ProfileMenu', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('opens on the profile button', () => {
    render(<ProfileMenu onOpenSettings={() => {}} />)
    expect(menu()).toBeNull()
    press(trigger())
    expect(menu()).not.toBeNull()
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
  })

  it('closes again when the button is pressed a second time', () => {
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    expect(menu()).not.toBeNull()
    press(trigger())
    expect(menu()).toBeNull()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('lists the sections the sidebar leaves out, then Settings', () => {
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    expect(items().map(i => i.textContent)).toEqual(['Library', 'Schema', 'Settings…'])
  })

  it('opens the Library and Schema', () => {
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    press(items()[0] as HTMLElement)
    expect(screen.getByTestId('active-section')).toHaveTextContent('library')
    expect(menu()).toBeNull()
    press(trigger())
    // The open one is marked as the page you are on.
    expect(items()[0]).toHaveAttribute('aria-current', 'page')
    press(items()[1] as HTMLElement)
    expect(screen.getByTestId('active-section')).toHaveTextContent('schema')
  })

  it('returns the Library to the page walked to from it, and to its list after a jump', () => {
    // A page walked to from the Library has a "Library" crumb back to the
    // list, so the menu returns there, as Home does (2026-10-06). A node a
    // link opened is no visit: the Library opens on its list.
    let nav: ReturnType<typeof useNavigationContext> | null = null
    function Grab() {
      nav = useNavigationContext()
      return null
    }
    render(<><ProfileMenu onOpenSettings={() => {}} /><Grab /></>)
    act(() => nav!.navigateToBlock('jose', [LIBRARY_BLOCK_ID], 1, 'link'))
    press(trigger())
    press(items()[0] as HTMLElement)
    expect(nav!.view).toEqual({ type: 'section', section: 'library' })

    act(() => nav!.navigateToBlock('solaris', [LIBRARY_BLOCK_ID], 0, 'link'))
    act(() => nav!.navigateToSection('home'))
    press(trigger())
    press(items()[0] as HTMLElement)
    expect(nav!.view).toMatchObject({ type: 'block', blockId: 'solaris', pathFrom: 0 })
  })

  it('hands Settings to the shell and closes', () => {
    const onOpenSettings = vi.fn()
    render(<ProfileMenu onOpenSettings={onOpenSettings} />)
    press(trigger())
    press(items()[2] as HTMLElement)
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    expect(menu()).toBeNull()
  })

  it('hides the icons from assistive tech', () => {
    // They decorate a label that already says what they show.
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    const icons = document.querySelectorAll('.icon')
    expect(icons.length).toBeGreaterThan(0)
    for (const icon of icons) expect(icon).toHaveAttribute('aria-hidden', 'true')
  })

  it('moves focus onto the first entry when it opens', () => {
    // The menu portals to the end of <body>, so without this a keyboard user
    // would tab through the entire document to reach what they just opened.
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    expect(document.activeElement?.textContent).toContain('Library')
  })

  it('walks the entries with the arrow keys, wrapping at both ends', () => {
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    const menuEl = menu() as HTMLElement
    fireEvent.keyDown(menuEl, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Schema')
    fireEvent.keyDown(menuEl, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Settings…')
    fireEvent.keyDown(menuEl, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Library')
    fireEvent.keyDown(menuEl, { key: 'ArrowUp' })
    expect(document.activeElement?.textContent).toContain('Settings…')
    fireEvent.keyDown(menuEl, { key: 'Home' })
    expect(document.activeElement?.textContent).toContain('Library')
    fireEvent.keyDown(menuEl, { key: 'End' })
    expect(document.activeElement?.textContent).toContain('Settings…')
  })

  it('returns focus to the button when dismissed', () => {
    render(<ProfileMenu onOpenSettings={() => {}} />)
    press(trigger())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(trigger())
  })
})

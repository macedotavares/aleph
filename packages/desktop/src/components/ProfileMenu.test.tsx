// The profile menu: Settings (the Library, Tags, Properties and the Trash moved to the
// sidebar's bottom, TV1, docs/plans/trash-view.md). Does it open,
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
import { fireEvent, render, screen } from '@testing-library/react'
import { ProfileMenu } from './ProfileMenu.js'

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

  it('holds Settings, handed to the shell, and closes', () => {
    const onOpenSettings = vi.fn()
    render(<ProfileMenu onOpenSettings={onOpenSettings} />)
    press(trigger())
    expect(items().map(i => i.textContent)).toEqual(['Settings…'])
    press(items()[0] as HTMLElement)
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
    expect(document.activeElement?.textContent).toContain('Settings…')
    fireEvent.keyDown(menu() as HTMLElement, { key: 'ArrowDown' })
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

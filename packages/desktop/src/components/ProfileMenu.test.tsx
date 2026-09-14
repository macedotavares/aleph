// The appearance menu: does it open, choose, dismiss, and stay usable from
// the keyboard.
//
// The toggle case is the one worth writing down. `ContextMenu` dismisses on
// any outside mousedown, and the button that opened it is outside it, so a
// second press on the button lands as close-then-reopen and the menu appears
// stuck. Nothing about reading either file suggests it; it only shows up when
// the two are driven together.

import { describe, expect, it, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ProfileMenu } from './ProfileMenu.js'

/** A full press, as a pointer produces it. The mousedown is what matters. */
function press(el: Element): void {
  fireEvent.mouseDown(el)
  fireEvent.mouseUp(el)
  fireEvent.click(el)
}

const trigger = (): HTMLElement => screen.getByLabelText('Profile and settings')
const menu = (): HTMLElement | null => document.querySelector('[role="menu"]')
const items = (): HTMLButtonElement[] => [
  ...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
]

describe('ProfileMenu', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('opens on the profile button', () => {
    render(<ProfileMenu />)
    expect(menu()).toBeNull()
    press(trigger())
    expect(menu()).not.toBeNull()
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
  })

  it('closes again when the button is pressed a second time', () => {
    render(<ProfileMenu />)
    press(trigger())
    expect(menu()).not.toBeNull()
    press(trigger())
    expect(menu()).toBeNull()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('offers all three preferences, system included', () => {
    // Three states, not a switch. A binary toggle opts the user out of their
    // machine's own light/dark schedule the first time they touch it, with no
    // way back to it.
    render(<ProfileMenu />)
    press(trigger())
    const labels = items().map(i => i.textContent ?? '')
    expect(labels).toHaveLength(3)
    expect(labels[0]).toContain('Match system')
    expect(labels[1]).toContain('Light')
    expect(labels[2]).toContain('Dark')
  })

  it('applies a chosen theme and remembers it', () => {
    render(<ProfileMenu />)
    press(trigger())
    const dark = items().find(i => i.textContent?.includes('Dark'))
    expect(dark).toBeDefined()
    press(dark as HTMLElement)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem('aleph.theme')).toBe('dark')
    expect(menu()).toBeNull()
  })

  it('drops the attribute again for "match system"', () => {
    render(<ProfileMenu />)
    press(trigger())
    press(items().find(i => i.textContent?.includes('Dark')) as HTMLElement)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    press(trigger())
    press(items().find(i => i.textContent?.includes('Match system')) as HTMLElement)
    // Resolving "system" to a value here would freeze the app at whatever the
    // OS happened to be, and it would stop following it afterwards.
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(localStorage.getItem('aleph.theme')).toBe('system')
  })

  it('marks exactly one item checked', () => {
    render(<ProfileMenu />)
    press(trigger())
    const checked = items().filter(i => i.getAttribute('aria-checked') === 'true')
    expect(checked).toHaveLength(1)
    expect(checked[0]?.textContent).toContain('Match system')
  })

  it('gives the radio items an enclosing menu', () => {
    // role="menuitemradio" is only meaningful inside role="menu"; orphaned, it
    // is not announced as a choice at all.
    render(<ProfileMenu />)
    press(trigger())
    for (const item of items()) expect(item.closest('[role="menu"]')).not.toBeNull()
  })

  it('hides the ligature icons from assistive tech', () => {
    // The icons are ligatures, so an exposed one is read out as the literal
    // word "contrast" or "light_mode" beside the label it decorates.
    render(<ProfileMenu />)
    press(trigger())
    for (const icon of document.querySelectorAll('.material-symbols-rounded')) {
      expect(icon).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('moves focus onto the current choice when it opens', () => {
    // The menu portals to the end of <body>, so without this a keyboard user
    // would tab through the entire document to reach what they just opened.
    render(<ProfileMenu />)
    press(trigger())
    expect(document.activeElement?.textContent).toContain('Match system')
  })

  it('walks the items with the arrow keys, wrapping at both ends', () => {
    render(<ProfileMenu />)
    press(trigger())
    const menuEl = menu() as HTMLElement
    fireEvent.keyDown(menuEl, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Light')
    fireEvent.keyDown(menuEl, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Dark')
    fireEvent.keyDown(menuEl, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Match system')
    fireEvent.keyDown(menuEl, { key: 'ArrowUp' })
    expect(document.activeElement?.textContent).toContain('Dark')
    fireEvent.keyDown(menuEl, { key: 'Home' })
    expect(document.activeElement?.textContent).toContain('Match system')
    fireEvent.keyDown(menuEl, { key: 'End' })
    expect(document.activeElement?.textContent).toContain('Dark')
  })

  it('returns focus to the button when dismissed', () => {
    render(<ProfileMenu />)
    press(trigger())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(trigger())
  })
})

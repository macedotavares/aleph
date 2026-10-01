// The Settings pane (docs/plans/appearance-settings.md): the theme choice
// that moved here from the profile menu, the live appearance knobs, Revert
// and Use defaults. The pads' pixels are canvas and live in the e2e spec;
// here the keyboard drives them, which exercises the same path.

import { describe, expect, it, beforeEach, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DEFAULT_APPEARANCE } from '@aleph/shared'
import { SettingsPane } from './SettingsPane.js'

// jsdom has no matchMedia; the pane asks it which palette is drawing.
beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  for (const prop of ['--chrome-h', '--chrome-s', '--accent-h', '--accent-c']) {
    document.documentElement.style.removeProperty(prop)
  }
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  )
})

const tintPad = (): HTMLElement => screen.getByRole('slider', { name: /Chrome tint/ })
const storedAppearance = (): unknown => JSON.parse(localStorage.getItem('aleph.appearance') ?? 'null')

describe('SettingsPane', () => {
  it('offers the three theme preferences and applies a choice', () => {
    render(<SettingsPane onClose={() => {}} />)
    const dark = screen.getByRole('radio', { name: 'Dark' })
    fireEvent.click(dark)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem('aleph.theme')).toBe('dark')
    // Three states, not a switch: "Match system" stays reachable.
    fireEvent.click(screen.getByRole('radio', { name: 'Match system' }))
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(localStorage.getItem('aleph.theme')).toBe('system')
  })

  it('moves the tint from the keyboard, applies it live and persists it', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    const style = document.documentElement.style
    expect(style.getPropertyValue('--chrome-h')).toBe(String(DEFAULT_APPEARANCE.chromeHue + 3))
    const stored = storedAppearance() as { chromeHue: number }
    expect(stored.chromeHue).toBe(DEFAULT_APPEARANCE.chromeHue + 3)
  })

  it('at the defaults the knobs come off the root, so the stylesheet rules', () => {
    render(<SettingsPane onClose={() => {}} />)
    const style = document.documentElement.style
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    expect(style.getPropertyValue('--chrome-h')).not.toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Use defaults' }))
    expect(style.getPropertyValue('--chrome-h')).toBe('')
    expect(style.getPropertyValue('--accent-c')).toBe('')
  })

  it('Revert returns to what the pane opened with, not the defaults', () => {
    // The pane opens on a saved tint…
    localStorage.setItem(
      'aleph.appearance',
      JSON.stringify({ ...DEFAULT_APPEARANCE, chromeHue: 140 }),
    )
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight', shiftKey: true })
    expect((storedAppearance() as { chromeHue: number }).chromeHue).toBe(155)
    // …and Revert restores that tint, where Use defaults would restore 282.
    fireEvent.click(screen.getByRole('button', { name: 'Revert' }))
    expect((storedAppearance() as { chromeHue: number }).chromeHue).toBe(140)
  })

  it('disables Revert and Use defaults when there is nothing to do', () => {
    render(<SettingsPane onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Revert' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Use defaults' })).toBeDisabled()
    fireEvent.keyDown(tintPad(), { key: 'ArrowUp' })
    expect(screen.getByRole('button', { name: 'Revert' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Use defaults' })).toBeEnabled()
  })

  it('closes on Escape and on a click outside, not on one inside', () => {
    const onClose = vi.fn()
    render(<SettingsPane onClose={onClose} />)
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(document.body)
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('never stores an invalid pair', () => {
    // Drive the accent to the grey floor; the guardrail holds it off it.
    render(<SettingsPane onClose={() => {}} />)
    const accent = screen.getByRole('slider', { name: /Accent/ })
    for (let i = 0; i < 30; i++) fireEvent.keyDown(accent, { key: 'ArrowDown' })
    const stored = storedAppearance() as { accentSat: number }
    expect(stored.accentSat).toBeGreaterThan(0)
  })
})

// The Settings pane (docs/plans/appearance-settings.md, revised
// 2026-10-01): a window, not a popover. A click outside does nothing; edits
// preview live and persist only on Save; closing — or unmounting any other
// way — discards what was not saved. The theme stays immediate, as it was
// in the profile menu. The pads' pixels are canvas and live in the e2e
// spec; here the keyboard drives them, which exercises the same path.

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
const rootHue = (): string => document.documentElement.style.getPropertyValue('--chrome-h')
const stored = (): unknown => JSON.parse(localStorage.getItem('aleph.appearance') ?? 'null')

describe('SettingsPane', () => {
  it('offers the three theme preferences and applies a choice at once', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem('aleph.theme')).toBe('dark')
    // Three states, not a switch: "Match system" stays reachable.
    fireEvent.click(screen.getByRole('radio', { name: 'Match system' }))
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(localStorage.getItem('aleph.theme')).toBe('system')
  })

  it('previews an edit live without persisting it, and Save persists it', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    expect(rootHue()).toBe(String(DEFAULT_APPEARANCE.chromeHue + 3))
    expect(stored()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((stored() as { chromeHue: number }).chromeHue).toBe(DEFAULT_APPEARANCE.chromeHue + 3)
  })

  it('discards an unsaved preview when the pane goes, however it goes', () => {
    const { unmount } = render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    expect(rootHue()).not.toBe('')
    // Cmd+, toggling the pane away unmounts it without the close button.
    unmount()
    // Back to the saved values — the defaults, whose knobs come off the root.
    expect(rootHue()).toBe('')
    expect(stored()).toBeNull()
  })

  it('keeps what was saved when an unsaved edit on top is discarded', () => {
    localStorage.setItem(
      'aleph.appearance',
      JSON.stringify({ ...DEFAULT_APPEARANCE, chromeHue: 140 }),
    )
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight', shiftKey: true })
    expect(rootHue()).toBe('155')
    fireEvent.click(screen.getByRole('button', { name: 'Revert' }))
    expect(rootHue()).toBe('140')
    expect((stored() as { chromeHue: number }).chromeHue).toBe(140)
  })

  it('a click outside does nothing; Esc and the close button dismiss', () => {
    const onClose = vi.fn()
    render(<SettingsPane onClose={onClose} />)
    fireEvent.mouseDown(document.body)
    fireEvent.click(document.body)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('disables Save and Revert until something changed, Use defaults at the defaults', () => {
    render(<SettingsPane onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Revert' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Use defaults' })).toBeDisabled()
    fireEvent.keyDown(tintPad(), { key: 'ArrowUp' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Revert' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Use defaults' })).toBeEnabled()
  })

  it('Use defaults stages the designed palette; Save makes it stick', () => {
    localStorage.setItem(
      'aleph.appearance',
      JSON.stringify({ ...DEFAULT_APPEARANCE, chromeHue: 140 }),
    )
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Use defaults' }))
    expect(rootHue()).toBe('')
    // Staged, not saved: the stored tint still says 140.
    expect((stored() as { chromeHue: number }).chromeHue).toBe(140)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect((stored() as { chromeHue: number }).chromeHue).toBe(DEFAULT_APPEARANCE.chromeHue)
  })

  it('the accent axis bottoms out on the safe floor, never grey', () => {
    render(<SettingsPane onClose={() => {}} />)
    const accent = screen.getByRole('slider', { name: /Accent/ })
    for (let i = 0; i < 30; i++) fireEvent.keyDown(accent, { key: 'ArrowDown' })
    // Saturation 0 is a position ON the strip: the derived chroma stays at
    // the per-hue floor, so the knob the root carries is a colour.
    const c = Number(document.documentElement.style.getPropertyValue('--accent-c'))
    expect(c).toBeGreaterThanOrEqual(0.05)
  })
})

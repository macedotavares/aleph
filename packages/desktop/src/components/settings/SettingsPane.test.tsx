// The Settings pane (docs/plans/appearance-settings.md, revised
// 2026-10-01): a window, not a popover. A click outside does nothing; edits
// preview live and persist only on Save; closing — or unmounting any other
// way — discards what was not saved. The theme stays immediate, as it was
// in the profile menu. The strips' pixels are canvas and live in the e2e
// spec; here the keyboard drives them, which exercises the same path.
//
// The colours, the text and spellcheck are the workspace's settings
// (docs/plans/v2-self-contained-workspace.md), which the main process keeps:
// here a bridge stands in for it, holding them and taking each write.

import { describe, expect, it, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { DEFAULT_APPEARANCE, DEFAULT_WORKSPACE_SETTINGS, readAppearanceSettings, type WorkspaceSettings } from '@aleph/shared'
import { followWorkspaceSettings, loadWorkspaceSettings } from '../../lib/workspace-settings.js'
import { SettingsPane } from './SettingsPane.js'

/** The workspace's settings as the main process keeps them, and each write the window sent. */
let kept: WorkspaceSettings
let writes: Array<Partial<WorkspaceSettings>>
/** The main process's word of a change made in another window. */
let tell: ((settings: WorkspaceSettings) => void) | null = null

function workspace(seed: Partial<WorkspaceSettings> = {}): void {
  kept = { ...DEFAULT_WORKSPACE_SETTINGS, ...seed }
  writes = []
  vi.stubGlobal('aleph', {
    workspaceSettingsSync: () => kept,
    setWorkspaceSettings: async (patch: Partial<WorkspaceSettings>) => {
      writes.push(patch)
      kept = { ...kept, ...patch }
      return kept
    },
    onWorkspaceSettingsChanged: (callback: (settings: WorkspaceSettings) => void) => {
      tell = callback
      return () => {}
    },
  })
  // The window's boot read.
  loadWorkspaceSettings()
}

// jsdom has no matchMedia; the pane asks it which palette is drawing.
beforeEach(() => {
  workspace()
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  for (const prop of ['--chrome-h', '--chrome-s', '--chrome-depth', '--accent-h', '--accent-c', '--accent-l', '--accent-l-dark']) {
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

const tintPad = (): HTMLElement => screen.getByRole('slider', { name: 'Chrome hue' })
const rootHue = (): string => document.documentElement.style.getPropertyValue('--chrome-h')
const rootProp = (name: string): string => document.documentElement.style.getPropertyValue(name)
// A strip steps by a hundredth, Shift by a twentieth, rounded to a thousandth.
const stepHue = (hue: number, step: number) => (Math.round((hue / 360 + step) * 1000) / 1000) * 360
/** The colours the window wrote, the last of them; undefined for none. */
const savedColours = () => writes.flatMap((w) => (w.appearance === undefined ? [] : [w.appearance])).at(-1)

describe('SettingsPane', () => {
  it('offers the three theme preferences and applies a choice at once', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem('aleph.theme')).toBe('dark')
    // Three states, not a switch: "Auto" stays reachable.
    fireEvent.click(screen.getByRole('radio', { name: 'Auto' }))
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(localStorage.getItem('aleph.theme')).toBe('system')
  })

  it('previews an edit live without persisting it, and Save persists it', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    const hue = stepHue(DEFAULT_APPEARANCE.chromeHue, 0.01)
    expect(Number(rootHue())).toBeCloseTo(hue, 6)
    expect(savedColours()).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(savedColours()?.chromeHue).toBeCloseTo(hue, 6)
    expect(kept.appearance.chromeHue).toBeCloseTo(hue, 6)
  })

  it('discards an unsaved preview when the pane goes, however it goes', () => {
    const { unmount } = render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    expect(rootHue()).not.toBe('')
    // Cmd+, toggling the pane away unmounts it without the close button.
    unmount()
    // Back to the saved values — the defaults, whose knobs come off the root.
    expect(rootHue()).toBe('')
    expect(savedColours()).toBeUndefined()
  })

  it('keeps what was saved when an unsaved edit on top is discarded', () => {
    workspace({ appearance: { ...DEFAULT_APPEARANCE, chromeHue: 140 } })
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight', shiftKey: true })
    expect(Number(rootHue())).toBeCloseTo(stepHue(140, 0.05), 6)
    fireEvent.click(screen.getByRole('button', { name: 'Revert' }))
    expect(rootHue()).toBe('140')
    expect(savedColours()).toBeUndefined()
    expect(kept.appearance.chromeHue).toBe(140)
  })

  it('shows a save made in another window at once, and keeps an unsaved draft through the next', () => {
    if (tell === null) followWorkspaceSettings()
    render(<SettingsPane onClose={() => {}} />)
    act(() => tell?.({ ...kept, appearance: { ...DEFAULT_APPEARANCE, chromeHue: 140 } }))
    expect(rootHue()).toBe('140')
    fireEvent.keyDown(tintPad(), { key: 'ArrowRight' })
    act(() => tell?.({ ...kept, appearance: { ...DEFAULT_APPEARANCE, chromeHue: 200 } }))
    expect(Number(rootHue())).toBeCloseTo(stepHue(140, 0.01), 6)
    // Reverted, the window draws what the other saved last.
    fireEvent.click(screen.getByRole('button', { name: 'Revert' }))
    expect(rootHue()).toBe('200')
  })

  it('keeps a text step and the spellcheck switch in the workspace’s settings at once', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }))
    expect(document.documentElement.getAttribute('data-text-size')).toBe('large')
    expect(writes).toContainEqual({ text: { face: 'default', size: 'large', width: 'standard' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Spellcheck' }))
    expect(screen.getByRole('switch', { name: 'Spellcheck' })).toHaveAttribute('aria-checked', 'true')
    expect(writes).toContainEqual({ spellcheck: true })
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
    workspace({ appearance: { ...DEFAULT_APPEARANCE, chromeHue: 140 } })
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Use defaults' }))
    expect(rootHue()).toBe('')
    // Staged: the workspace's tint still says 140.
    expect(kept.appearance.chromeHue).toBe(140)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(savedColours()?.chromeHue).toBe(DEFAULT_APPEARANCE.chromeHue)
  })

  it('the accent axis bottoms out on the safe floor, never grey', () => {
    render(<SettingsPane onClose={() => {}} />)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Accent vividness' }), { key: 'Home' })
    // Vividness 0 is a position ON the strip: the derived chroma stays at
    // the per-hue floor, so the knob the root carries is a colour.
    expect(Number(rootProp('--accent-c'))).toBeGreaterThanOrEqual(0.05)
  })

  it('the depth strip steps the chrome down, the designed palette at its start', () => {
    render(<SettingsPane onClose={() => {}} />)
    const depth = screen.getByRole('slider', { name: 'Chrome depth' })
    expect(depth).toHaveAttribute('aria-valuenow', '0')
    fireEvent.keyDown(depth, { key: 'End' })
    expect(rootProp('--chrome-depth')).toBe('1.0000')
    expect(depth).toHaveAttribute('aria-valuetext', '100%')
  })

  it('loads a record saved before the depth, its colours as they were', () => {
    // The main process reads the file's record so.
    workspace({ appearance: readAppearanceSettings({ chromeHue: 263.77, chromeSat: 0.1266, accentHue: 13.59, accentSat: 1 }) })
    render(<SettingsPane onClose={() => {}} />)
    expect(screen.getByRole('slider', { name: 'Accent hue' })).toHaveAttribute('aria-valuetext', '14°')
    expect(screen.getByRole('slider', { name: 'Chrome depth' })).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})

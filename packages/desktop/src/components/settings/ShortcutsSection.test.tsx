import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { effectiveKeys, resetKeymap } from '../../lib/keymap.js'
import { IS_MAC } from '../../lib/keys.js'
import { formatKeys } from '../../lib/actions.js'
import { ShortcutsSection } from './ShortcutsSection.js'

// The question before keys move (backlog #1735): nothing changes until the
// person says so.

const MOD = IS_MAC ? { metaKey: true } : { ctrlKey: true }
const T = formatKeys('Mod+T')

afterEach(() => {
  cleanup()
  resetKeymap()
  vi.unstubAllGlobals()
})

const keysButton = (name: string) => screen.getByRole('button', { name: `${name} keys` })
const give = (name: string, key: string, code: string) => {
  fireEvent.click(keysButton(name))
  fireEvent.keyDown(window, { key, code, ...MOD })
}
const question = () => screen.queryByText(`${T} belongs to New tab. Use it for Add tag instead?`)

describe('keys another action has', () => {
  it('names the holder and changes nothing until confirmed', () => {
    render(<ShortcutsSection />)
    give('Add tag', 't', 'KeyT')
    expect(question()).toBeTruthy()
    expect(effectiveKeys('app.new-tab')).toBe('Mod+T')
    expect(effectiveKeys('row.add-tag')).toBe('Mod+Shift+T')
  })

  it('moves them on Use it here, and the other is left with none', () => {
    render(<ShortcutsSection />)
    give('Add tag', 't', 'KeyT')
    fireEvent.click(screen.getByRole('button', { name: 'Use it here' }))
    expect(effectiveKeys('row.add-tag')).toBe('Mod+T')
    expect(effectiveKeys('app.new-tab')).toBeUndefined()
    expect(keysButton('New tab').textContent).toBe('None')
    expect(screen.getByText(`${T} belonged to New tab, which has no keys now.`)).toBeTruthy()
  })

  it('keeps both on Cancel, on Escape and on leaving the page', () => {
    const page = render(<ShortcutsSection />)
    const both = () => [effectiveKeys('row.add-tag'), effectiveKeys('app.new-tab')]
    give('Add tag', 't', 'KeyT')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(question()).toBeNull()
    give('Add tag', 't', 'KeyT')
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' })
    expect(question()).toBeNull()
    expect(both()).toEqual(['Mod+Shift+T', 'Mod+T'])
    give('Add tag', 't', 'KeyT')
    page.unmount()
    expect(both()).toEqual(['Mod+Shift+T', 'Mod+T'])
  })

  it('asks the same before Reset takes a default back', () => {
    render(<ShortcutsSection />)
    give('Add tag', 't', 'KeyT')
    fireEvent.click(screen.getByRole('button', { name: 'Use it here' }))
    const newTabRow = keysButton('New tab').closest('.settings-item')
    fireEvent.click([...(newTabRow?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Reset') as Element)
    expect(screen.getByText(`${T} belongs to Add tag. Use it for New tab instead?`)).toBeTruthy()
    expect(effectiveKeys('row.add-tag')).toBe('Mod+T')
    fireEvent.click(screen.getByRole('button', { name: 'Use it here' }))
    expect(effectiveKeys('app.new-tab')).toBe('Mod+T')
    expect(effectiveKeys('row.add-tag')).toBeUndefined()
  })

  // Backlog #2347: stage 1's release has identity, and so Share…, without N4's Publish… entries.
  it.each([false, true])('lists Publish’s entries only where publishing is offered: %s', (publishing) => {
    vi.stubGlobal('aleph', { identity: true, publishing, captureKeyStatus: () => Promise.resolve({ keys: null, registered: false }) })
    render(<ShortcutsSection />)
    expect(keysButton('Share…')).toBeTruthy()
    for (const name of ['Publish…', 'Publish changes…', 'Copy public link', 'Unpublish…']) {
      expect(screen.queryByRole('button', { name: `${name} keys` }) !== null, name).toBe(publishing)
    }
  })

  it('has no row for an action whose keys can’t be moved (Settings › About says them)', () => {
    render(<ShortcutsSection />)
    expect(screen.queryByRole('button', { name: 'Settings keys' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Select all keys' })).toBeNull()
    expect(screen.queryByText('Select all')).toBeNull()
    expect(keysButton('Command palette')).toBeTruthy()
  })

  it('refuses the menu’s own keys and a fixed action’s', () => {
    render(<ShortcutsSection />)
    give('Add tag', 'c', 'KeyC')
    expect(screen.getByText(`${formatKeys('Mod+C')} belongs to Copy, which can’t be moved. Add tag keeps its keys.`)).toBeTruthy()
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA', ...MOD })
    expect(screen.getByText(`${formatKeys('Mod+A')} belongs to Select all, which can’t be moved. Add tag keeps its keys.`)).toBeTruthy()
    expect(effectiveKeys('row.add-tag')).toBe('Mod+Shift+T')
  })
})

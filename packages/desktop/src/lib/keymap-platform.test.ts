import { afterEach, describe, expect, it, vi } from 'vitest'

// The window's platform, stubbed: `platform.ts` reads it once from
// `navigator`, so a test sets it here, before each press is read.
const platform = vi.hoisted(() => ({ mac: false }))
vi.mock('./platform.js', () => ({
  get IS_MAC() {
    return platform.mac
  },
}))

import { bindKeys, effectiveKeys, eventMatches, historyStep, keysOf, resetKeymap, tabStep } from './keymap.js'
import { changeWorkspaceSettings } from './workspace-settings.js'

const press = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init)
const TAB = { key: 'Tab', code: 'Tab' }

afterEach(() => {
  resetKeymap()
  platform.mac = false
})

describe('Ctrl in a binding, off the Mac', () => {
  it('matches Ctrl+Tab and Ctrl+Shift+Tab by the Control key', () => {
    platform.mac = false
    expect(eventMatches('Ctrl+Tab', press({ ...TAB, ctrlKey: true }))).toBe(true)
    expect(eventMatches('Ctrl+Tab', press({ ...TAB }))).toBe(false)
    expect(eventMatches('Ctrl+Tab', press({ ...TAB, ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(eventMatches('Ctrl+Tab', press({ ...TAB, metaKey: true }))).toBe(false)
    expect(eventMatches('Ctrl+Shift+Tab', press({ ...TAB, ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(eventMatches('Ctrl+Shift+Tab', press({ ...TAB, ctrlKey: true }))).toBe(false)
  })

  it('matches the quick capture default by Control and Alt', () => {
    platform.mac = false
    expect(eventMatches('Ctrl+Alt+Space', press({ key: ' ', code: 'Space', ctrlKey: true, altKey: true }))).toBe(true)
    expect(eventMatches('Ctrl+Alt+Space', press({ key: ' ', code: 'Space', ctrlKey: true }))).toBe(false)
  })

  it('leaves Mod as it was: Control, and no other key', () => {
    platform.mac = false
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', ctrlKey: true }))).toBe(true)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', metaKey: true }))).toBe(false)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB' }))).toBe(false)
    expect(eventMatches('Mod+[', press({ key: '[', code: 'Digit8', ctrlKey: true, altKey: true }))).toBe(true)
  })

  it('records Control as Mod, which is its name there', () => {
    platform.mac = false
    expect(keysOf(press({ ...TAB, ctrlKey: true }))).toBe('Mod+Tab')
  })
})

describe('Ctrl and Mod, on the Mac', () => {
  it('keeps them two keys: Ctrl+Tab by Control, Mod+Tab by Command', () => {
    platform.mac = true
    expect(eventMatches('Ctrl+Tab', press({ ...TAB, ctrlKey: true }))).toBe(true)
    expect(eventMatches('Ctrl+Tab', press({ ...TAB, metaKey: true }))).toBe(false)
    expect(eventMatches('Ctrl+Tab', press({ ...TAB }))).toBe(false)
    expect(eventMatches('Mod+Tab', press({ ...TAB, metaKey: true }))).toBe(true)
    expect(eventMatches('Mod+Tab', press({ ...TAB, ctrlKey: true }))).toBe(false)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', metaKey: true }))).toBe(true)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', ctrlKey: true }))).toBe(false)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', metaKey: true, ctrlKey: true }))).toBe(false)
  })

  it('shadows nothing: a Ctrl binding leaves a Mod binding of the same key alone', () => {
    platform.mac = true
    expect(eventMatches('Mod+Tab', press({ ...TAB, metaKey: true }))).toBe(true)
    void changeWorkspaceSettings({ shortcuts: { 'row.note': 'Mod+Tab' } })
    expect(effectiveKeys('app.next-tab')).toBe('Ctrl+Tab')
    expect(eventMatches('Mod+Tab', press({ ...TAB, metaKey: true }))).toBe(true)
    expect(eventMatches('Ctrl+Tab', press({ ...TAB, ctrlKey: true }))).toBe(true)
  })

  it('takes no keys from Ctrl+Tab for Mod+Tab', () => {
    platform.mac = true
    expect(bindKeys('row.note', 'Mod+Tab')).toBeNull()
    expect(effectiveKeys('app.next-tab')).toBe('Ctrl+Tab')
  })

  it('records Command as Mod and Control as Ctrl', () => {
    platform.mac = true
    expect(keysOf(press({ ...TAB, ctrlKey: true }))).toBe('Ctrl+Tab')
    expect(keysOf(press({ ...TAB, metaKey: true }))).toBe('Mod+Tab')
  })
})

describe('a Ctrl binding and a Mod binding of the same key, off the Mac', () => {
  const ctrlTab = () => press({ ...TAB, ctrlKey: true })

  it('lets the binding that names Ctrl win: Mod+Tab yields to the default Ctrl+Tab', () => {
    platform.mac = false
    void changeWorkspaceSettings({ shortcuts: { 'row.note': 'Mod+Tab' } })
    expect(effectiveKeys('app.next-tab')).toBe('Ctrl+Tab')
    expect(eventMatches('Ctrl+Tab', ctrlTab())).toBe(true)
    expect(eventMatches('Mod+Tab', ctrlTab())).toBe(false)
  })

  it('lets a Ctrl binding a person gave win over a Mod binding too', () => {
    platform.mac = false
    void changeWorkspaceSettings({ shortcuts: { 'row.note': 'Mod+K', 'row.duplicate': 'Ctrl+K' } })
    const k = press({ key: 'k', code: 'KeyK', ctrlKey: true })
    expect(eventMatches('Ctrl+K', k)).toBe(true)
    expect(eventMatches('Mod+K', k)).toBe(false)
  })

  it('lets the Mod binding match again once no binding names Ctrl for that press', () => {
    platform.mac = false
    void changeWorkspaceSettings({ shortcuts: { 'row.note': 'Mod+Tab', 'app.next-tab': null } })
    expect(eventMatches('Mod+Tab', ctrlTab())).toBe(true)
    // Shift is part of the press: Ctrl+Shift+Tab's binding doesn't shadow Mod+Tab.
    void changeWorkspaceSettings({ shortcuts: { 'row.note': 'Mod+Tab' } })
    expect(eventMatches('Mod+Tab', press({ ...TAB, ctrlKey: true, shiftKey: true }))).toBe(false)
  })

  it('lets a global action’s Ctrl keys shadow nothing: the system takes them before the window', () => {
    platform.mac = false
    expect(eventMatches('Alt+Mod+Space', press({ key: '\u00a0', code: 'Space', ctrlKey: true, altKey: true }))).toBe(true)
  })

  it('leaves a Mod binding with a Ctrl binding of another key alone', () => {
    platform.mac = false
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', ctrlKey: true }))).toBe(true)
    expect(eventMatches('Mod+Shift+Z', press({ key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true }))).toBe(true)
  })

  it('counts Ctrl+Tab and Mod+Tab as one chord there: binding one takes it from the other', () => {
    platform.mac = false
    expect(bindKeys('row.note', 'Mod+Tab')).toBe('app.next-tab')
    expect(effectiveKeys('app.next-tab')).toBeUndefined()
    expect(effectiveKeys('row.note')).toBe('Mod+Tab')
    expect(eventMatches('Mod+Tab', ctrlTab())).toBe(true)
  })
})

describe('the tab step reads the keys of next-tab and previous-tab', () => {
  const ctrlTab = () => press({ ...TAB, ctrlKey: true })
  const ctrlShiftTab = () => press({ ...TAB, ctrlKey: true, shiftKey: true })
  const ctrlJ = () => press({ key: 'j', code: 'KeyJ', ctrlKey: true })

  it('steps by the defaults', () => {
    platform.mac = true
    expect(tabStep(ctrlTab())).toBe(1)
    expect(tabStep(ctrlShiftTab())).toBe(-1)
    expect(tabStep(press({ ...TAB }))).toBe(0)
  })

  it('steps by a rebound key and leaves the old one alone', () => {
    platform.mac = true
    void changeWorkspaceSettings({ shortcuts: { 'app.next-tab': 'Ctrl+J' } })
    expect(tabStep(ctrlJ())).toBe(1)
    expect(tabStep(ctrlTab())).toBe(0)
    expect(tabStep(ctrlShiftTab())).toBe(-1)
  })

  it('steps no more once an action is unbound', () => {
    platform.mac = true
    void changeWorkspaceSettings({ shortcuts: { 'app.previous-tab': null } })
    expect(tabStep(ctrlShiftTab())).toBe(0)
    expect(tabStep(ctrlTab())).toBe(1)
  })
})

describe('the history step reads the keys of Back and Forward', () => {
  const cmdOpen = () => press({ key: '[', code: 'BracketLeft', metaKey: true })
  const cmdClose = () => press({ key: ']', code: 'BracketRight', metaKey: true })
  const cmdB = () => press({ key: 'b', code: 'KeyB', metaKey: true, altKey: true })

  it('steps by the defaults', () => {
    platform.mac = true
    expect(historyStep(cmdOpen())).toBe(-1)
    expect(historyStep(cmdClose())).toBe(1)
    expect(historyStep(press({ key: '[', code: 'BracketLeft' }))).toBe(0)
  })

  it('steps back by a rebound key and leaves the old one alone', () => {
    platform.mac = true
    void changeWorkspaceSettings({ shortcuts: { 'go.back': 'Mod+Alt+B' } })
    expect(historyStep(cmdB())).toBe(-1)
    expect(historyStep(cmdOpen())).toBe(0)
    expect(historyStep(cmdClose())).toBe(1)
  })

  it('steps no more once an action is unbound', () => {
    platform.mac = true
    void changeWorkspaceSettings({ shortcuts: { 'go.forward': null } })
    expect(historyStep(cmdClose())).toBe(0)
    expect(historyStep(cmdOpen())).toBe(-1)
  })
})

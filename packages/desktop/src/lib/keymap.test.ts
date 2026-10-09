import { afterEach, describe, expect, it } from 'vitest'
import { bindKeys, effectiveKeys, eventMatches, keysOf, resetKeymap } from './keymap.js'
import { IS_MAC } from './keys.js'

const MOD = IS_MAC ? { metaKey: true } : { ctrlKey: true }
const press = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init)

afterEach(() => resetKeymap())

describe('a press read against keys (K2)', () => {
  it('matches a letter by the layout or its place, with the modifiers exact', () => {
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', ...MOD }))).toBe(true)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB', ...MOD, shiftKey: true }))).toBe(false)
    expect(eventMatches('Mod+B', press({ key: 'b', code: 'KeyB' }))).toBe(false)
  })

  it('matches a digit by its place, whatever Shift types', () => {
    expect(eventMatches('Mod+Shift+2', press({ key: '@', code: 'Digit2', shiftKey: true, ...MOD }))).toBe(true)
    expect(eventMatches('Mod+Shift+2', press({ key: '"', code: 'Digit2', shiftKey: true, ...MOD }))).toBe(true)
  })

  it('matches a symbol by the character, Option or not: a Portuguese layout types [ with Option', () => {
    expect(eventMatches('Mod+[', press({ key: '[', code: 'BracketLeft', ...MOD }))).toBe(true)
    expect(eventMatches('Mod+[', press({ key: '[', code: 'Digit8', altKey: true, ...MOD }))).toBe(true)
    expect(eventMatches('Mod+[', press({ key: '“', code: 'BracketLeft', altKey: true, ...MOD }))).toBe(false)
  })

  it('matches Space by its place: Option+Space types a no-break space on the Mac', () => {
    expect(eventMatches('Alt+Mod+Space', press({ key: '\u00a0', code: 'Space', altKey: true, ...MOD }))).toBe(true)
    expect(eventMatches('Mod+Space', press({ key: ' ', code: 'Space', ...MOD }))).toBe(true)
    expect(eventMatches('Mod+Space', press({ key: ' ', code: 'Space', altKey: true, ...MOD }))).toBe(false)
  })
})

describe('recording keys (K2)', () => {
  it('names a chord, and refuses typing', () => {
    expect(keysOf(press({ key: 'k', code: 'KeyK', ...MOD }))).toBe('Mod+K')
    expect(keysOf(press({ key: 'K', code: 'KeyK', shiftKey: true, ...MOD }))).toBe('Shift+Mod+K')
    expect(keysOf(press({ key: '∫', code: 'KeyB', altKey: true, ...MOD }))).toBe('Alt+Mod+B')
    expect(keysOf(press({ key: '[', code: 'Digit8', altKey: true, ...MOD }))).toBe('Mod+[')
    expect(keysOf(press({ key: 'Tab', code: 'Tab' }))).toBe('Tab')
    expect(keysOf(press({ key: '\u00a0', code: 'Space', altKey: true, ...MOD }))).toBe('Alt+Mod+Space')
    expect(keysOf(press({ key: 'b', code: 'KeyB' }))).toBeNull()
    expect(keysOf(press({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }))).toBeNull()
  })

  it('takes keys another action had, and puts defaults back', () => {
    expect(effectiveKeys('text.bold')).toBe('Mod+B')
    expect(bindKeys('text.italic', 'Mod+B')).toBe('text.bold')
    expect(effectiveKeys('text.italic')).toBe('Mod+B')
    expect(effectiveKeys('text.bold')).toBeUndefined()
    bindKeys('text.bold', undefined)
    expect(effectiveKeys('text.bold')).toBe('Mod+B')
    resetKeymap()
    expect(effectiveKeys('text.italic')).toBe('Mod+I')
  })
})

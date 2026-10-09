import { describe, expect, it } from 'vitest'
import { acceleratorOf, QUICK_CAPTURE_KEYS } from './capture.js'

describe('acceleratorOf', () => {
  it('turns the default keys into the accelerator Electron registers', () => {
    expect(acceleratorOf(QUICK_CAPTURE_KEYS)).toBe('Control+Alt+Space')
  })

  it('reads Mod, letters, digits, arrows and symbols', () => {
    expect(acceleratorOf('Mod+Shift+K')).toBe('CommandOrControl+Shift+K')
    expect(acceleratorOf('Ctrl+Alt+7')).toBe('Control+Alt+7')
    expect(acceleratorOf('Alt+ArrowUp')).toBe('Alt+Up')
    expect(acceleratorOf('Mod+[')).toBe('CommandOrControl+[')
    expect(acceleratorOf('Mod++')).toBe('CommandOrControl+Plus')
    expect(acceleratorOf('Ctrl+Escape')).toBe('Control+Esc')
  })

  it('takes an F key alone', () => {
    expect(acceleratorOf('F13')).toBe('F13')
  })

  it('refuses keys every app types, and characters with no key of their own', () => {
    expect(acceleratorOf('Tab')).toBeNull()
    expect(acceleratorOf('Shift+ArrowUp')).toBeNull()
    expect(acceleratorOf('Shift+K')).toBeNull()
    expect(acceleratorOf('Ctrl+ç')).toBeNull()
  })
})

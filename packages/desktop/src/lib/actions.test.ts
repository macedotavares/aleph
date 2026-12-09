import { describe, expect, it } from 'vitest'
import { formatKeys, matchActions, nameWithKeys, type PaletteAction } from './actions.js'
import { IS_MAC } from './keys.js'

const A = (name: string): PaletteAction => ({ id: name, name, group: 'Row', run: () => {} })

describe('the palette’s matching (K1)', () => {
  it('ranks a start, then words that start, then a name that holds the text', () => {
    // By the search rule (S5): the beginnings of words, in any order.
    const found = (name: string, query: string) => matchActions([A(name)], query, 0).length === 1
    expect(found('Turn into code block', 'turn')).toBe(true)
    expect(found('Turn into code block', 'code bl')).toBe(true)
    expect(found('Turn into code block', 'o co')).toBe(false)
    expect(found('Bold', 'x')).toBe(false)
    // With room, what a typo may have meant, marked near.
    expect(matchActions([A('Collapse all')], 'colapse')).toEqual([expect.objectContaining({ name: 'Collapse all', near: true })])
    const names = matchActions([A('Turn into code block'), A('Inline code'), A('Code')], 'code').map((a) => a.name)
    expect(names).toEqual(['Code', 'Turn into code block', 'Inline code'])
  })

  it('keeps the list’s order with nothing typed', () => {
    expect(matchActions([A('b'), A('a')], '').map((a) => a.name)).toEqual(['b', 'a'])
  })

  it('writes keys as the platform does', () => {
    expect(formatKeys('Mod+Shift+ArrowUp')).toBe(IS_MAC ? '⇧⌘↑' : 'Ctrl+⇧↑')
    expect(formatKeys('Mod+[')).toBe(IS_MAC ? '⌘[' : 'Ctrl+[')
    // A modifier alone, the one a click takes.
    expect(formatKeys('Shift')).toBe('⇧')
    expect(formatKeys('Mod+Shift+2')).toBe(IS_MAC ? '⇧⌘2' : 'Ctrl+⇧2')
    expect(formatKeys('Ctrl+Alt+Space')).toBe(IS_MAC ? '⌃⌥Space' : 'Ctrl+Alt+Space')
    expect(formatKeys('Mod')).toBe(IS_MAC ? '⌘' : 'Ctrl')
    expect(formatKeys('Alt+Enter')).toBe(IS_MAC ? '⌥↩' : 'Alt+Enter')
    expect(formatKeys('Mod+B')).toBe(IS_MAC ? '⌘B' : 'Ctrl+B')
    // Home and End as the Mac's menus draw them (#151).
    expect(formatKeys('Mod+Home')).toBe(IS_MAC ? '⌘↖' : 'Ctrl+Home')
    expect(formatKeys('Mod+End')).toBe(IS_MAC ? '⌘↘' : 'Ctrl+End')
  })

  it('names a control’s keys in its tooltip as the platform writes them, or none for an action with no key', () => {
    // The titlebar's Back wrote ⌘[ on every system until 2026-12-01.
    expect(nameWithKeys('Back', 'Mod+[')).toBe(IS_MAC ? 'Back (⌘[)' : 'Back (Ctrl+[)')
    expect(nameWithKeys('Settings', 'Mod+,')).toBe(IS_MAC ? 'Settings (⌘,)' : 'Settings (Ctrl+,)')
    expect(nameWithKeys('Back', undefined)).toBe('Back')
  })
})

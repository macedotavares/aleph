import { describe, expect, it } from 'vitest'
import { formatKeys, matchActions, matchScore, type PaletteAction } from './actions.js'
import { IS_MAC } from './keys.js'

const A = (name: string): PaletteAction => ({ id: name, name, group: 'Row', run: () => {} })

describe('the palette’s matching (K1)', () => {
  it('ranks a start, then words that start, then a name that holds the text', () => {
    expect(matchScore('Turn into code block', 'turn')).toBe(3)
    expect(matchScore('Turn into code block', 'code bl')).toBe(2)
    expect(matchScore('Turn into code block', 'o co')).toBe(1)
    expect(matchScore('Bold', 'x')).toBeNull()
    const names = matchActions([A('Turn into code block'), A('Inline code'), A('Code')], 'code').map((a) => a.name)
    expect(names).toEqual(['Code', 'Turn into code block', 'Inline code'])
  })

  it('keeps the list’s order with nothing typed', () => {
    expect(matchActions([A('b'), A('a')], '').map((a) => a.name)).toEqual(['b', 'a'])
  })

  it('writes keys as the platform does', () => {
    expect(formatKeys('Mod+Shift+ArrowUp')).toBe(IS_MAC ? '⇧⌘↑' : 'Ctrl+Shift+↑')
    expect(formatKeys('Mod+[')).toBe(IS_MAC ? '⌘[' : 'Ctrl+[')
    expect(formatKeys('Alt+Enter')).toBe(IS_MAC ? '⌥↩' : 'Alt+Enter')
    expect(formatKeys('Mod+B')).toBe(IS_MAC ? '⌘B' : 'Ctrl+B')
  })
})

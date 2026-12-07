import { describe, expect, it } from 'vitest'
import { findPassage } from './pdf-passage.js'
import { present } from '@aleph/shared'

describe("a clipping's passage found on a page (MD2b)", () => {
  const page = 'The outliner is the one\nsurface. Every block has one rendering primi-\ntive, and the affordances a context adds are decorations.'

  it('finds the passage across the layer\'s line breaks and a hyphenated word', () => {
    expect(findPassage(page, 'one surface. Every block has one rendering primitive, and')).toEqual([20, 79])
    expect(page.slice(20, 79)).toBe('one\nsurface. Every block has one rendering primi-\ntive, and')
  })

  it('reads case and spacing aside', () => {
    expect(findPassage(page, 'THE  OUTLINER')).toEqual([0, 12])
  })

  it('falls back to the start of a passage whose end was edited', () => {
    const edited = 'Every block has one rendering primitive, and the affordances a context adds are my own words now'
    const found = findPassage(page, edited)
    expect(found).not.toBeNull()
    expect(page.slice(present(found)[0], present(found)[1]).startsWith('Every block has one rendering primi-')).toBe(true)
  })

  it('finds nothing for a passage from another page, or an empty one', () => {
    expect(findPassage(page, 'Second page has more words')).toBeNull()
    expect(findPassage(page, '   ')).toBeNull()
  })

  it('treats the passage\'s own punctuation literally', () => {
    expect(findPassage('a (b) c', '(b)')).toEqual([2, 5])
  })
})

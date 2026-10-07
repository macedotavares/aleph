import { describe, expect, it } from 'vitest'
import { bulletGlyphFor, isLineGlyph, type BulletGlyphInput } from './bullet-glyph.js'

const plain: BulletGlyphInput = { isSearch: false, isTag: false, fieldType: null, isClone: false }

describe('bulletGlyphFor', () => {
  it('draws a node as a dot, and its clone as a diamond', () => {
    expect(bulletGlyphFor(plain)).toBe('dot')
    expect(bulletGlyphFor({ ...plain, isClone: true })).toBe('diamond')
  })

  it('draws a field by its type', () => {
    expect(bulletGlyphFor({ ...plain, fieldType: 'text' })).toBe('field-text')
    expect(bulletGlyphFor({ ...plain, fieldType: 'date' })).toBe('field-date')
    expect(bulletGlyphFor({ ...plain, fieldType: 'boolean' })).toBe('field-boolean')
  })

  it('gives tags, fields, search nodes and trails no clone form', () => {
    expect(bulletGlyphFor({ ...plain, isSearch: true, isClone: true })).toBe('search')
    expect(bulletGlyphFor({ ...plain, isTrail: true, isClone: true })).toBe('trail')
    expect(bulletGlyphFor({ ...plain, isTag: true, isClone: true })).toBe('tag')
    expect(bulletGlyphFor({ ...plain, fieldType: 'search-result', isClone: true })).toBe('field-search-result')
  })
})

describe('isLineGlyph', () => {
  it('is true for every glyph but the solid dot and diamond', () => {
    expect(isLineGlyph('dot')).toBe(false)
    expect(isLineGlyph('diamond')).toBe(false)
    expect(isLineGlyph('search')).toBe(true)
    expect(isLineGlyph('trail')).toBe(true)
    expect(isLineGlyph('tag')).toBe(true)
    expect(isLineGlyph('field-number')).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { bulletGlyphFor, type BulletGlyphInput } from './bullet-glyph.js'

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

  it('gives tags, fields and search nodes no clone form', () => {
    expect(bulletGlyphFor({ ...plain, isSearch: true, isClone: true })).toBe('search')
    expect(bulletGlyphFor({ ...plain, isTag: true, isClone: true })).toBe('tag')
    expect(bulletGlyphFor({ ...plain, fieldType: 'url', isClone: true })).toBe('field-url')
  })
})

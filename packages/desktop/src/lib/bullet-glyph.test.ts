import { describe, expect, it } from 'vitest'
import type { PrimitiveType } from '@aleph/shared'
import { bulletGlyphFor, isLineGlyph, type BulletGlyphInput } from './bullet-glyph.js'

const plain: BulletGlyphInput = { isSearch: false, isTag: false, isFormula: false, fieldType: null, isClone: false }

describe('bulletGlyphFor', () => {
  it('draws a node as a dot, and its clone as a diamond', () => {
    expect(bulletGlyphFor(plain)).toBe('dot')
    expect(bulletGlyphFor({ ...plain, isClone: true })).toBe('diamond')
  })

  it('draws a field by its type', () => {
    expect(bulletGlyphFor({ ...plain, fieldType: 'free' })).toBe('field-free')
    expect(bulletGlyphFor({ ...plain, fieldType: 'date' })).toBe('field-date')
    expect(bulletGlyphFor({ ...plain, fieldType: 'boolean' })).toBe('field-boolean')
  })

  it('gives tags, fields and search nodes no clone form', () => {
    expect(bulletGlyphFor({ ...plain, isSearch: true, isClone: true })).toBe('search')
    expect(bulletGlyphFor({ ...plain, isTag: true, isClone: true })).toBe('tag')
    expect(bulletGlyphFor({ ...plain, fieldType: 'free', isClone: true })).toBe('field-free')
  })

  it('draws a formula as its f(x) mark, with no clone form', () => {
    expect(bulletGlyphFor({ ...plain, isFormula: true })).toBe('formula')
    expect(bulletGlyphFor({ ...plain, isFormula: true, isClone: true })).toBe('formula')
  })

  it('draws a type this build doesn\'t know with Free\'s glyph', () => {
    expect(bulletGlyphFor({ ...plain, fieldType: 'search-result' as PrimitiveType })).toBe('field-free')
  })
})

describe('isLineGlyph', () => {
  it('is true for every glyph but the solid dot and diamond', () => {
    expect(isLineGlyph('dot')).toBe(false)
    expect(isLineGlyph('diamond')).toBe(false)
    expect(isLineGlyph('search')).toBe(true)
    expect(isLineGlyph('tag')).toBe(true)
    expect(isLineGlyph('field-number')).toBe(true)
    expect(isLineGlyph('formula')).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { formatNoterPage, noterPage } from './noter-page.js'

describe("a clipping's place, as org-noter writes it (MD2)", () => {
  it('reads the page alone', () => {
    expect(noterPage('3')).toEqual({ page: 3, top: null, left: null })
    expect(noterPage(' 12 ')).toEqual({ page: 12, top: null, left: null })
  })

  it('reads the page and the height down it', () => {
    expect(noterPage('(3 . 0.4213)')).toEqual({ page: 3, top: 0.4213, left: null })
    expect(noterPage('(1 . 0)')).toEqual({ page: 1, top: 0, left: null })
    expect(noterPage('( 7 . 1.0 )')).toEqual({ page: 7, top: 1, left: null })
  })

  it('reads the precise form, with the width across', () => {
    expect(noterPage('(3 0.42 . 0.11)')).toEqual({ page: 3, top: 0.42, left: 0.11 })
  })

  it('reads nothing from what names no page', () => {
    expect(noterPage(null)).toBeNull()
    expect(noterPage('')).toBeNull()
    expect(noterPage('0')).toBeNull()
    expect(noterPage('(0 . 0.5)')).toBeNull()
    expect(noterPage('page 3')).toBeNull()
    expect(noterPage('(3 . x)')).toBeNull()
    expect(noterPage('(3 0.4)')).toBeNull()
  })

  it("writes Aleph's own form, four decimals, and reads it back", () => {
    expect(formatNoterPage({ page: 3, top: 0.42134567, left: null })).toBe('(3 . 0.4213)')
    expect(formatNoterPage({ page: 3, top: null, left: null })).toBe('3')
    expect(formatNoterPage({ page: 3, top: 0.5, left: 0.25 })).toBe('(3 0.5000 . 0.2500)')
    expect(noterPage(formatNoterPage({ page: 9, top: 0.1234, left: null }))).toEqual({ page: 9, top: 0.1234, left: null })
  })

  it('keeps a height inside the page', () => {
    expect(formatNoterPage({ page: 2, top: 1.2, left: null })).toBe('(2 . 1.0000)')
    expect(formatNoterPage({ page: 2, top: -0.1, left: null })).toBe('(2 . 0.0000)')
  })
})

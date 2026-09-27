import { describe, expect, it } from 'vitest'
import { canonicalTagName } from './tag-name.js'

// Org allows letters, digits, `_`, `@`, `#` and `%` in a tag; a `-` makes
// Emacs and uniorg read the whole `:…:` run as part of the heading's title.
describe('canonicalTagName', () => {
  it('joins words with `_`, which Org reads as part of the tag', () => {
    expect(canonicalTagName('Nova etiqueta')).toBe('nova_etiqueta')
    expect(canonicalTagName('book-club')).toBe('book_club')
  })

  it('keeps letters outside ASCII', () => {
    expect(canonicalTagName('Reunião')).toBe('reunião')
  })

  it('collapses runs and trims the ends', () => {
    expect(canonicalTagName('  --a -- b__ ')).toBe('a_b')
  })

  it('leaves nothing of a name with no letters or digits', () => {
    expect(canonicalTagName(' - ')).toBe('')
  })
})

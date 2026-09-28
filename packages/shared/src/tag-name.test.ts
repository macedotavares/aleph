import { describe, expect, it } from 'vitest'
import { canonicalTagName, displayTagName } from './tag-name.js'

// Org allows letters, digits, `_`, `@`, `#` and `%` in a tag; a `-` makes
// Emacs and uniorg read the whole `:…:` run as part of the heading's title.
describe('canonicalTagName', () => {
  it("keeps Org's @, # and %", () => {
    expect(canonicalTagName('@home')).toBe('@home')
    expect(canonicalTagName('C#')).toBe('c#')
    expect(canonicalTagName('50%')).toBe('50%')
  })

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

describe('displayTagName', () => {
  it('shows every `_` as a space', () => {
    expect(displayTagName('nova_etiqueta')).toBe('nova etiqueta')
    expect(displayTagName('a_b_c')).toBe('a b c')
  })

  it('leaves a one-word tag as it is', () => {
    expect(displayTagName('reunião')).toBe('reunião')
  })
})

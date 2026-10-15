import { describe, expect, it } from 'vitest'
import { passageText } from './passage-text.js'

describe('a passage selected in a PDF, as one paragraph (MD2)', () => {
  it("joins the text layer's lines with spaces", () => {
    expect(passageText('The first line\nthe second line\nthe third.')).toBe('The first line the second line the third.')
  })

  it('mends a word hyphenated across a line end', () => {
    expect(passageText('all the infor-\nmation it holds')).toBe('all the information it holds')
    // A hyphen before a capital stays: a name, a range.
    expect(passageText('the Jekyll-\nHyde pair')).toBe('the Jekyll- Hyde pair')
  })

  it('collapses runs of spaces and trims the ends', () => {
    expect(passageText('  two   words   here \n')).toBe('two words here')
    expect(passageText('\n \n')).toBe('')
  })

  it('reads CRLF as a line end', () => {
    expect(passageText('one\r\ntwo')).toBe('one two')
  })
})

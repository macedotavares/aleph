import { describe, expect, it } from 'vitest'
import { blankLinkSpans, linkEndAt, linkSpans } from './link-spans.js'

const cut = (s: string) => linkSpans(s).map(([a, b]) => s.slice(a, b))

describe('link spans', () => {
  it('holds a bare address, with or without a scheme, and leaves its trailing punctuation', () => {
    expect(cut('see https://porto.example/guide, and http://a.org/x. also www.porto.pt!')).toEqual([
      'https://porto.example/guide',
      'http://a.org/x',
      'www.porto.pt',
    ])
  })
  it('holds a web link whole, with its label, and one written as its address', () => {
    expect(cut('a [[https://x.com/p][Porto guide]] b [[https://y.org]] c')).toEqual([
      '[[https://x.com/p][Porto guide]]',
      '[[https://y.org]]',
    ])
  })
  it('holds an id link and a file link whole, a nested one with its outer link', () => {
    expect(cut('[[id:a][x [[id:b][Porto]] y]] [[file:/p/Porto.pdf][Porto]]')).toEqual([
      '[[id:a][x [[id:b][Porto]] y]]',
      '[[file:/p/Porto.pdf][Porto]]',
    ])
  })
  it('holds an id link and a file link with no label', () => {
    expect(cut('a [[id:abc-2026]] b [[file:assets/porto.png]] c')).toEqual(['[[id:abc-2026]]', '[[file:assets/porto.png]]'])
  })
  it('holds nothing in plain text, and no address that starts inside a word', () => {
    expect(cut('Porto and xhttps://nope, www is a word')).toEqual([])
  })
  it('blanks the spans to spaces of the same length', () => {
    const s = 'Porto https://porto.example/guide Porto'
    expect(blankLinkSpans(s)).toBe(`Porto ${' '.repeat(27)} Porto`)
  })
  it('gives the end of the link that starts at a place, and null where none does', () => {
    const s = 'a [[id:a][x [[id:b][B]] y]] b [[https://y.org]]'
    expect(linkEndAt(s, 2)).toBe(27)
    expect(linkEndAt(s, 30)).toBe(s.length)
    expect(linkEndAt(s, 0)).toBeNull()
    expect(linkEndAt('[[id:a][never closed', 0)).toBeNull()
  })
  it('blanks a formula in a sentence whole, its links and its words with it (FX5)', () => {
    const s = 'Porto {=IF([[id:a][Porto]]="Porto";1;0)} Porto'
    expect(blankLinkSpans(s)).toBe(`Porto ${' '.repeat(34)} Porto`)
    // A `{=` no `}` closes is plain text, and its words stay.
    expect(blankLinkSpans('Porto {=Porto')).toBe('Porto {=Porto')
    // A formula in a link's label goes with the link, and an address beside a formula with it.
    expect(blankLinkSpans('[[id:a][x {=1} y]] z')).toBe(`${' '.repeat(18)} z`)
  })
})

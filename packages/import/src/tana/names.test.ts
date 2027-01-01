import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { namePieces, orgText, plainText, readMarkup, webPiece, type NameLinks } from './names.js'

const days: string[] = []
const links: NameLinks = {
  zone: 'Europe/Lisbon',
  mention: (ref) => (ref === 'gone' ? { label: 'Far away' } : { id: `id-${ref}`, label: `Node ${ref}` }),
  linkDay: (iso) => {
    days.push(iso)
  },
}
const org = (name: string): string => orgText(readMarkup(name), links)

// A day's label names its year in any other year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T12:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a name in Tana’s markup', () => {
  it('keeps each mark as Org’s', () => {
    expect(org('**b** __i__ ~~s~~ ^^h^^ `c`')).toBe('*b* /i/ +s+ ==h== ~c~')
  })

  it('leaves a mark that never closes as typed', () => {
    expect(plainText(readMarkup('2 ** 3 and __init'), links)).toBe('2 ** 3 and __init')
  })

  it('reads links, mentions, aliases and dates', () => {
    expect(org('[a](https://e.com/x_(y)) [[n1]] [other]([[n1]]) [[date:2026-10-15]]')).toBe(
      '[[https://e.com/x_(y)][a]] [[id:id-n1][Node n1]] [[id:id-n1][other]] [[id:00000000-0000-0000-0003-000020261015][Thursday, 15 October]]',
    )
    expect(days).toContain('2026-10-15')
  })

  it('says a node the export doesn’t hold in words', () => {
    expect(org('see [[gone]]')).toBe('see Far away')
  })

  it('leaves what is in code alone', () => {
    // A zero-width space keeps Org from reading a link in it.
    expect(org('`[[n1]] **x**`')).toBe('~[\u200b[n1]] **x**~')
  })
})

describe('a name in parts', () => {
  it('reads each part’s entities once, and joins its formats', () => {
    const pieces = namePieces({
      nameParts: [
        { type: 'text', text: '&amp;lt; ', formats: [] },
        { type: 'text', text: 'x', formats: ['bold', 'code'] },
        { type: 'user', user: 'Ada' },
      ],
    })
    expect(orgText(pieces, links)).toMatch(/^&lt; \*.?~x~.?\*.?Ada$/u)
  })

  it('puts a name on one line', () => {
    expect(orgText(namePieces({ nameParts: [{ type: 'text', text: 'a\n  b' }] }), links)).toBe('a b')
  })
})

describe('a link', () => {
  it('that Aleph opens none of is its words and address', () => {
    expect(webPiece('mailto:a@e.com', 'Ada', [])).toEqual({ kind: 'text', text: 'Ada (a@e.com)', em: [] })
  })
})

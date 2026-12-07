import { describe, expect, it } from 'vitest'
import { hostTimeZone, present } from '@aleph/shared'
import { parse as parseIn } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { isQuoteBegin, isQuoteEnd, joinQuoteLines, quoteBlockLines } from './quote-block.js'
import { ROOT_BLOCK_ID } from './types.js'

/** The Mac's zone: the times these tests write and read are its. */
const ZONE = hostTimeZone()
const parse = (text: string) => parseIn(text, ZONE)

// Quote blocks (MD2, docs/plans/media-figures.md): a `:KIND: quote` heading
// with no text, its passage an Org quote block after the drawer, and a
// clipping's place as `:NOTER_PAGE:`, org-noter's location.

function write(
  passage: string,
  extra: (d: ReturnType<typeof emptySerializeData>) => void = () => {},
): string {
  const data = emptySerializeData(ZONE)
  data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
  data.blocks.set('q', [passage, 0])
  data.blockKinds.set('q', 'quote')
  data.children.set(ROOT_BLOCK_ID, ['q'])
  extra(data)
  return serialize(data)
}

function readBack(text: string, id = 'q') {
  const block = parse(text).find(b => b.id === id)
  if (!block) throw new Error(`no block ${id}`)
  return block
}

describe('the quote block lines', () => {
  it('reads the markers in any case and indent', () => {
    expect(isQuoteBegin('#+begin_quote')).toBe(true)
    expect(isQuoteBegin('  #+BEGIN_QUOTE')).toBe(true)
    expect(isQuoteBegin('#+begin_quote x')).toBe(false)
    expect(isQuoteBegin('#+begin_src')).toBe(false)
    expect(isQuoteEnd('#+end_quote')).toBe(true)
    expect(isQuoteEnd('\t#+End_Quote ')).toBe(true)
    expect(isQuoteEnd('#+end_src')).toBe(false)
  })

  it('writes the passage as one line between the markers, escaped', () => {
    expect(quoteBlockLines('A passage.')).toEqual(['#+begin_quote', 'A passage.', '#+end_quote'])
    expect(quoteBlockLines('')).toEqual(['#+begin_quote', '#+end_quote'])
    expect(quoteBlockLines('* item copied from a list')).toEqual(['#+begin_quote', ',* item copied from a list', '#+end_quote'])
    expect(quoteBlockLines('two\nlines')).toEqual(['#+begin_quote', 'two lines', '#+end_quote'])
  })

  it('joins the lines read with spaces, blank ones dropped, the escape off', () => {
    expect(joinQuoteLines(['A paragraph filled', 'in Emacs over', 'three lines.'])).toBe('A paragraph filled in Emacs over three lines.')
    expect(joinQuoteLines(['', '  first ', '', 'second', ''])).toBe('first second')
    expect(joinQuoteLines([',* item'])).toBe('* item')
  })
})

describe('a quote block in the file', () => {
  it('writes an empty heading, :KIND: quote, and the passage as a quote block', () => {
    const text = write('The passage, as one paragraph.')
    expect(text).toContain('** \n:PROPERTIES:\n:ID: q\n')
    expect(text).toContain(':KIND: quote\n:END:\n#+begin_quote\nThe passage, as one paragraph.\n#+end_quote\n')
    const block = readBack(text)
    expect(block.kind).toBe('quote')
    expect(block.content).toBe('The passage, as one paragraph.')
    expect(block.clipPlace).toBeNull()
    expect(block.note).toBe('')
  })

  it('writes the place after :KIND:, and reads it back as written', () => {
    const text = write('A clipping.', d => d.clipPlaces.set('q', '(3 . 0.4213)'))
    expect(text).toContain(':KIND: quote\n:NOTER_PAGE: (3 . 0.4213)\n:END:\n')
    expect(readBack(text).clipPlace).toBe('(3 . 0.4213)')
  })

  it("reads org-noter's other forms as written", () => {
    for (const place of ['3', '(3 0.42 . 0.11)']) {
      const text = write('A clipping.', d => d.clipPlaces.set('q', place))
      expect(readBack(text).clipPlace).toBe(place)
    }
  })

  it('round-trips a passage whose line would read as structure', () => {
    for (const passage of ['* item copied from a list', ':PROPERTIES: as text', 'plain']) {
      const text = write(passage)
      const block = readBack(text)
      expect(block.content).toBe(passage)
      expect(serialize(dataOf(block.content))).toBe(text)
    }
  })

  it('reads a paragraph filled in Emacs back as one line', () => {
    const text = write('x').replace('#+begin_quote\nx\n#+end_quote', '#+begin_quote\nA paragraph filled\nin Emacs over\n\nthree lines.\n#+end_quote')
    expect(readBack(text).content).toBe('A paragraph filled in Emacs over three lines.')
  })

  it('keeps what Emacs alone writes: text on the heading opens the note, later lines are the note', () => {
    const text = write('The passage.')
      .replace('** \n:PROPERTIES:\n:ID: q', '** A caption typed in Emacs\n:PROPERTIES:\n:ID: q')
      .replace('#+end_quote\n', '#+end_quote\nA remark after it.\n')
    const block = readBack(text)
    expect(block.content).toBe('The passage.')
    expect(block.note).toBe('A caption typed in Emacs\nA remark after it.')
  })

  it('reads a quote heading with no quote block as its heading text', () => {
    const text = write('x').replace('** \n', '** Typed on the heading\n').replace('#+begin_quote\nx\n#+end_quote\n', '')
    const block = readBack(text)
    expect(block.kind).toBe('quote')
    expect(block.content).toBe('Typed on the heading')
  })

  it('reads only the first quote block as the passage; a second is note text', () => {
    const text = write('First.').replace('#+end_quote\n', '#+end_quote\n#+begin_quote\nSecond.\n#+end_quote\n')
    const block = readBack(text)
    expect(block.content).toBe('First.')
    expect(block.note).toBe('#+begin_quote\nSecond.\n#+end_quote')
  })

  it('leaves a quote block under a plain heading as note text', () => {
    const text = write('x').replace(':KIND: quote\n', '')
    const block = readBack(text)
    expect(block.kind).toBeNull()
    expect(block.content).toBe('')
    expect(block.note).toBe('#+begin_quote\nx\n#+end_quote')
  })

  it('a heading still ends an unclosed quote block', () => {
    const text = write('x').replace('x\n#+end_quote\n', 'x\n') + '** After\n:PROPERTIES:\n:ID: a\n:END:\n'
    expect(readBack(text).content).toBe('x')
    expect(readBack(text, 'a').content).toBe('After')
  })
})

describe("the PDF a row names (MD2b)", () => {
  const host = (extra: (d: ReturnType<typeof emptySerializeData>) => void) => {
    const data = emptySerializeData(ZONE)
    data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
    data.blocks.set('h', ['[[file:assets/paper.pdf][paper.pdf]]', 0])
    data.blocks.set('q', ['A clipping.', 0])
    data.blockKinds.set('q', 'quote')
    data.children.set(ROOT_BLOCK_ID, ['h'])
    data.children.set('h', ['q'])
    extra(data)
    return data
  }

  it("is written as the row's own, after its times, and read back as no ad-hoc value", () => {
    const data = host(d => {
      d.clipPlaces.set('q', '(1 . 0.5)')
      d.clipDocuments.set('h', 'assets/paper.pdf')
    })
    const text = serialize(data)
    expect(text).toMatch(/:ID: h\n:CREATED: [^\n]+\n:NOTER_DOCUMENT: assets\/paper\.pdf\n:END:\n/u)
    const back = present(parse(text).find(b => b.id === 'h'))
    expect(back.properties).toEqual([])
    expect(back.clipDocument).toBe('assets/paper.pdf')
  })

  it('is not written for a row that names none, clippings under it or not', () => {
    expect(serialize(host(d => d.clipPlaces.set('q', '(1 . 0.5)')))).not.toContain('NOTER_DOCUMENT')
  })

  it("a clipping's own document is written after its place and read back", () => {
    const data = host(d => {
      d.clipPlaces.set('q', '(1 . 0.5)')
      d.clipDocuments.set('q', 'assets/paper.pdf')
    })
    const text = serialize(data)
    expect(text).toContain(':KIND: quote\n:NOTER_PAGE: (1 . 0.5)\n:NOTER_DOCUMENT: assets/paper.pdf\n:END:\n')
    expect(present(parse(text).find(b => b.id === 'q')).clipDocument).toBe('assets/paper.pdf')
  })

  it("a heading's own document is kept as read: an org-noter root survives a save", () => {
    const data = host(d => {
      d.blocks.set('h', ['Notes on the paper', 0])
      d.clipDocuments.set('h', 'assets/paper.pdf')
    })
    const text = serialize(data)
    expect(text).toContain('** Notes on the paper\n:PROPERTIES:\n:ID: h\n')
    expect(text).toContain(':NOTER_DOCUMENT: assets/paper.pdf\n')
    expect(present(parse(text).find(b => b.id === 'h')).clipDocument).toBe('assets/paper.pdf')
  })
})

function dataOf(passage: string) {
  const data = emptySerializeData(ZONE)
  data.blocks.set(ROOT_BLOCK_ID, ['Root', 0])
  data.blocks.set('q', [passage, 0])
  data.blockKinds.set('q', 'quote')
  data.children.set(ROOT_BLOCK_ID, ['q'])
  return data
}

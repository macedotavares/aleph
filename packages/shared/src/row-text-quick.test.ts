// The quick shape (backlog #1712): text that opens no markup, with links of
// the form Aleph writes, is read in one pass. Held here against the reader
// it stands in for, on the shapes it takes and on text built to sit a piece
// or two from them, so the two never read a text apart.

import { describe, expect, it } from 'vitest'
import { seededBelow } from './formula/inline-samples.js'
import { flattenLevel, Source } from './row-levels.js'
import { contentToPlainText, quickPlainText } from './row-text.js'

/** The reader's plain text of `text`, with no quick shape. */
const read = (text: string): string => flattenLevel({ source: new Source(text), from: 0, to: text.length })

const QUIET = ['a', 'Z', 'é', 'α', 'Я', '0', '9', '٣', ' ', '.', ',', ':', ';', '%', "'", '"', '(', ')', '-', '\u00a0', '\u202f']
const IDS = ['a', '0193a2b4-0000-7000-8000-000000000001', 'A-b-0', '-', '12']

/** Pieces of links, markup openers and escapes, each alone. */
const OPENERS = [
  '[',
  ']',
  '[[',
  ']]',
  '][',
  '[[id:',
  'id:',
  '[[id:a][',
  '[[file:a][',
  '[[http://a][',
  '*',
  '/',
  '_',
  '=',
  '~',
  '+',
  '\\',
  '{=',
  '}',
  '\n',
  '\u200b',
  '#',
  '@',
  '<',
  '>',
]

/** Markup that reads as markup when whole: a span of each emphasis, a link with no label, an address with a space, a formula. */
const MARKED = ['*b*', ' *b* ', '/b/', ' _b_ ', '=b=', '~b~', ' +b+ ', '[[id:a]]', '[[id:a b][c]]', '[[id:a][b]', '{=1}']

/** `most` picks or fewer from `from`, at least `least`. */
function run(below: (n: number) => number, from: readonly string[], most: number, least = 0): string {
  let out = ''
  for (let k = least + below(most - least + 1); k > 0; k--) out += from[below(from.length)] ?? ''
  return out
}

/** A text of the quick shape: quiet characters and links, up to five stretches. */
function shaped(below: (n: number) => number): string {
  let text = ''
  for (let k = below(6); k > 0; k--) {
    text += below(2) === 0 ? run(below, QUIET, 8) : `[[id:${IDS[below(IDS.length)] ?? 'a'}][${run(below, QUIET, 6, 1)}]]`
  }
  return text
}

describe('the quick shape (backlog #1712)', () => {
  it('reads a few texts as the reader does, and leaves the rest to it', () => {
    const taken = [
      'Met [[id:0193a2b4-0000-7000-8000-000000000001][someone]] at noon',
      '1[[id:a][2]]3',
      '[[id:a][b]][[id:c][d]]',
      '[[id:a][ ]]',
      '',
      'plain words, 12.5%',
    ]
    for (const text of taken) expect(quickPlainText(text), JSON.stringify(text)).toBe(read(text))
    expect(contentToPlainText('Met [[id:a][someone]] at noon')).toBe('Met someone at noon')
    const left = [
      '[[id:a]]',
      '[[id:a][]]',
      '[[id:a][*b*]]',
      '[[id:a b][c]]',
      '[[id:a][b]',
      'a\nb',
      '[[file:a][b]]',
      '[[https://example.org][b]]',
      '*a*',
      '[[id:a][[[id:b][c]]]]',
    ]
    for (const text of left) expect(quickPlainText(text), JSON.stringify(text)).toBeNull()
  })

  it('takes 5,000 texts of its shape and reads each as the reader does', () => {
    const below = seededBelow(1712)
    for (let n = 0; n < 5000; n++) {
      const text = shaped(below)
      expect(quickPlainText(text), JSON.stringify(text)).toBe(read(text))
    }
  })

  it('agrees with the reader on 20,000 texts of its shape with other pieces put in', () => {
    const pieces = [...QUIET, ...OPENERS, ...MARKED]
    const below = seededBelow(2026)
    let taken = 0
    for (let n = 0; n < 20000; n++) {
      let text = shaped(below)
      for (let k = 1 + below(3); k > 0; k--) {
        const at = below(text.length + 1)
        text = text.slice(0, at) + (pieces[below(pieces.length)] ?? '') + text.slice(at)
      }
      const quick = quickPlainText(text)
      if (quick === null) continue
      taken++
      expect(quick, JSON.stringify(text)).toBe(read(text))
    }
    // Enough of them keep the quick shape for the comparison to mean something.
    expect(taken).toBeGreaterThan(2000)
  })
})

// A quote block's Org quote block (MD2, docs/plans/media-figures.md): the
// lines between `#+begin_quote` and `#+end_quote` under a `:KIND: quote`
// heading, C3's pattern for code.
//
// The passage is one paragraph on one line. Reading joins the block's lines
// with a space and drops blank ones, so a paragraph filled in Emacs (`M-q`)
// reads back as the one line it was. A line that would read as structure
// takes the note's comma escape, which reading takes off.

import { escapeNoteLine, unescapeNoteLine } from './note.js'

/** `#+begin_quote`, any case and indent. */
const BEGIN = /^[ \t]*#\+begin_quote[ \t]*$/iu
const END = /^[ \t]*#\+end_quote[ \t]*$/iu

export function isQuoteBegin(line: string): boolean {
  return BEGIN.test(line)
}

export function isQuoteEnd(line: string): boolean {
  return END.test(line)
}

/** The passage the block's lines hold: one paragraph, blank lines dropped. */
export function joinQuoteLines(lines: readonly string[]): string {
  return lines
    .map(line => unescapeNoteLine(line.trim()))
    .filter(line => line !== '')
    .join(' ')
}

/**
 * The lines a quote block is written as, `#+begin_quote` and `#+end_quote`
 * included. An empty passage has no line between them.
 */
export function quoteBlockLines(passage: string): string[] {
  const line = passage.replaceAll('\n', ' ').trim()
  return line === '' ? ['#+begin_quote', '#+end_quote'] : ['#+begin_quote', escapeNoteLine(line), '#+end_quote']
}

// What Cmd+F ranks a result by, beside its meaning (docs/plans/s3-search-box.md,
// one list): the query found whole, its words in order (TASKS.md, Search,
// 2026-10-15), and the share of its words a text holds, a plural aside
// (2026-10-13). A word matches a query word with accents and case ignored,
// and by its stem: a plural reads as its singular, in Portuguese and in
// English ("reuniões" is "reunião", "cities" is "city"). The marks and the
// match are the search rule's (`search-words.ts`, S5).

import { sameWord } from './search-words.js'
import { present } from './present'

const WORD = /[\p{L}\p{N}]+/gu

/**
 * Where `text` holds the whole of a query of two words or more, its words
 * in order, accents, case and a plural aside, and nothing between them but
 * what is no word ("Porque é que troquei" in "Porque é que troquei de…"):
 * [start, end) offsets of each run, in order. A one-word query is no
 * phrase; its word is its match (the search rule, docs/plans/s5-one-search.md).
 */
export function phraseRanges(text: string, query: string): Array<[number, number]> {
  const wanted = [...query.matchAll(WORD)].map(m => m[0])
  if (wanted.length < 2) return []
  const words = [...text.matchAll(WORD)]
  const out: Array<[number, number]> = []
  for (let i = 0; i + wanted.length <= words.length; i++) {
    if (!wanted.every((w, k) => sameWord(present(words[i + k])[0], w))) continue
    const first = present(words[i])
    const last = present(words[i + wanted.length - 1])
    out.push([first.index, last.index + last[0].length])
    i += wanted.length - 1
  }
  return out
}

/**
 * The share of `query`'s words, three letters or more, that `text` holds as
 * words, accents, case and a plural aside: 1 when it holds them all. Short
 * words ("a", "de", "em") say nothing of what a text is about. Cmd+F lifts a
 * result by it (docs/plans/s3-search-box.md, one list).
 */
export function sharedWordShare(text: string, query: string): number {
  const wanted = [...query.matchAll(WORD)].map(m => m[0]).filter(w => w.length >= 3)
  if (wanted.length === 0) return 0
  const have = [...text.matchAll(WORD)].map(m => m[0])
  return wanted.filter(w => have.some(h => sameWord(h, w))).length / wanted.length
}

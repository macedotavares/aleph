// The words a text shares with a query (TASKS.md, Search, your answer of
// 2026-10-13): Cmd+F marks them in each result. A word matches a query word
// with accents and case ignored, and by its stem: a plural reads as its
// singular, in Portuguese and in English ("reuniões" is "reunião", "cities"
// is "city"). The stem is a light one of Aleph's own, plurals only, so a
// word never matches another it merely starts like.

/** A word's letters, lower case, accents off. */
export function foldWord(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

// A plural's endings and the singular's, on folded text. The part before
// the ending keeps at least two letters, so "mais" is not "mal" and "reis"
// is not "rel". A bare "-es" comes off only where a singular ends as those
// that take it do, so "notes" is "note" and never "not".
const PLURALS: Array<[string, string, RegExp?]> = [
  ['oes', 'ao'], // reuniões, reunião
  ['aes', 'ao'], // alemães, alemão
  ['ais', 'al'], // animais, animal
  ['eis', 'el'], // papéis, papel
  ['ois', 'ol'], // lençóis, lençol
  ['uis', 'ul'], // azuis, azul
  ['ns', 'm'], // nuvens, nuvem
  ['ies', 'y'], // cities, city
  ['es', '', /(?:[rzsx]|ch|sh)$/], // flores, flor; vozes, voz; boxes, box
  ['s', ''], // casas, casa; notes, note
]

/** The forms a folded word may stand for: itself, and the singulars its endings allow. */
function forms(word: string): string[] {
  const out = [word]
  if (word.endsWith('ss')) return out
  for (const [plural, singular, after] of PLURALS) {
    if (!word.endsWith(plural)) continue
    const stem = word.slice(0, -plural.length)
    if (stem.length < 2 || stem.length + singular.length < 3) continue
    if (after !== undefined && !after.test(stem)) continue
    out.push(stem + singular)
  }
  return out
}

/** Whether two words are the same word, accents, case and a plural aside. */
export function sameWord(a: string, b: string): boolean {
  const fa = forms(foldWord(a))
  const fb = new Set(forms(foldWord(b)))
  return fa.some(f => fb.has(f))
}

const WORD = /[\p{L}\p{N}]+/gu

/** A query's words that say what it's about: three letters or more, unless it has none that long. */
function meaningfulWords(query: string): string[] {
  const words = [...query.matchAll(WORD)].map(m => m[0])
  const long = words.filter(w => w.length >= 3)
  return long.length > 0 ? long : words
}

/**
 * Where `text` holds one of `query`'s words: [start, end) offsets, in order.
 * Short words ("a", "no") count only in a query with nothing longer.
 */
export function sharedWordRanges(text: string, query: string): Array<[number, number]> {
  const wanted = meaningfulWords(query)
  if (wanted.length === 0) return []
  const out: Array<[number, number]> = []
  for (const m of text.matchAll(WORD)) {
    if (wanted.some(w => sameWord(m[0], w))) out.push([m.index, m.index + m[0].length])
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

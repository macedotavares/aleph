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
 * Where `text` holds the whole of a query of two words or more, its words
 * in order, accents, case and a plural aside, and nothing between them but
 * what is no word ("Porque é que deixei" in "Porque é que deixei de…"):
 * [start, end) offsets of each run, in order. A one-word query is no
 * phrase; its word is its match (TASKS.md, Search, 2026-10-15).
 */
export function phraseRanges(text: string, query: string): Array<[number, number]> {
  const wanted = [...query.matchAll(WORD)].map(m => m[0])
  if (wanted.length < 2) return []
  const words = [...text.matchAll(WORD)]
  const out: Array<[number, number]> = []
  for (let i = 0; i + wanted.length <= words.length; i++) {
    if (!wanted.every((w, k) => sameWord(words[i + k]![0], w))) continue
    const first = words[i]!
    const last = words[i + wanted.length - 1]!
    out.push([first.index, last.index + last[0].length])
    i += wanted.length - 1
  }
  return out
}

/**
 * Where `text` holds one of `query`'s words: [start, end) offsets, in order.
 * Short words ("a", "no") count only in a query with nothing longer, or
 * inside the query found whole, which is marked whole, its short words too.
 */
export function sharedWordRanges(text: string, query: string): Array<[number, number]> {
  const phrases = phraseRanges(text, query)
  const wanted = meaningfulWords(query)
  if (wanted.length === 0) return phrases
  const out: Array<[number, number]> = [...phrases]
  for (const m of text.matchAll(WORD)) {
    const start = m.index
    if (phrases.some(([a, b]) => start >= a && start < b)) continue
    if (wanted.some(w => sameWord(m[0], w))) out.push([start, start + m[0].length])
  }
  return out.sort((x, y) => x[0] - y[0])
}

/**
 * Where `text` starts with `query`, word by word, its last word as a prefix,
 * accents and case aside: [start, end) of the run, or null. "Noe" in "Noemi
 * Sandoval" for "noe", "Noemi San" for "noemi san". Cmd+F lists such a block
 * for its name, ahead of the rest, and marks what was typed of it (TASKS.md,
 * Search, your answer of 2026-10-20); everything else keeps whole words.
 */
export function nameStartRange(text: string, query: string): [number, number] | null {
  const wanted = [...query.matchAll(WORD)].map(m => foldWord(m[0]))
  const words = [...text.matchAll(WORD)]
  if (wanted.length === 0 || words.length < wanted.length) return null
  for (let i = 0; i < wanted.length - 1; i++) if (foldWord(words[i]![0]) !== wanted[i]) return null
  const last = words[wanted.length - 1]!
  const prefix = wanted[wanted.length - 1]!
  if (!foldWord(last[0]).startsWith(prefix)) return null
  // The prefix's end in the word as written, whose letters may fold to fewer.
  let end = last.index
  let folded = 0
  for (const ch of last[0]) {
    if (folded >= prefix.length) break
    folded += foldWord(ch).length
    end += ch.length
  }
  return [words[0]!.index, end]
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

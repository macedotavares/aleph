import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  WordMatch,
  editsOf,
  foldWord,
  holdsInOrder,
  matchRanges,
  matchesWords,
  rankByNames,
  rankByWords,
  searchWords,
  typedWords,
  wordMatchOf,
  wordVariants,
  wordsAt,
} from './search-words.js'

const fixture = JSON.parse(readFileSync(new URL('../fixtures/search-words.json', import.meta.url), 'utf8')) as {
  words: Array<{ text: string; words: string[] }>
  matches: Array<{ text: string; query: string; match: boolean }>
  variants: Array<{ word: string; variants: string[] }>
  kinds: Array<{ text: string; query: string; kind: WordMatch | null }>
  ranked: Array<{ items: string[]; query: string; ranked: Array<{ item: string; match: WordMatch | null }> }>
  marks: Array<{ text: string; query: string; near?: string[]; ranges: Array<[number, number]> }>
}

describe('the search rule (S5)', () => {
  it("cuts a text into its words as the fixture says", () => {
    for (const c of fixture.words) expect(searchWords(c.text), c.text).toEqual(c.words)
  })

  it('finds what the fixture says it finds', () => {
    for (const c of fixture.matches) {
      expect(matchesWords(searchWords(c.text), typedWords(c.query)), `"${c.query}" in "${c.text}"`).toBe(c.match)
    }
  })

  it("gives each word the other forms the fixture says", () => {
    for (const c of fixture.variants) expect([...wordVariants(c.word)].sort(), c.word).toEqual(c.variants)
  })

  it('reads how a text answers what was typed as the fixture says', () => {
    for (const c of fixture.kinds) {
      expect(wordMatchOf(searchWords(c.text), typedWords(c.query)), `"${c.query}" in "${c.text}"`).toBe(c.kind)
    }
  })

  it('ranks a list held in memory as the fixture says', () => {
    for (const c of fixture.ranked) {
      expect(rankByWords(c.items, c.query, (s) => s).map(({ item, match }) => ({ item, match })), c.query).toEqual(c.ranked)
    }
  })

  it('marks a text where the fixture says', () => {
    for (const c of fixture.marks) expect(matchRanges(c.text, c.query, c.near ?? []), `"${c.query}" in "${c.text}"`).toEqual(c.ranges)
  })

  it('keeps where each word stands, so a mark lands on the text as written', () => {
    const text = 'Zé, a Reunião'
    expect(wordsAt(text).map((w) => text.slice(w.start, w.end))).toEqual(['Zé', 'a', 'Reunião'])
  })

  // The system's word breaker cuts a run of a script written without spaces, and the words it finds there follow its
  // dictionary, which differs between machines. So each such run holds what any cut must give: more than one word,
  // each the text at its offsets, folded, in order with none overlapping. The words around such a run are the rule's
  // own, and hold to the letter (S7, docs/test-audit.md).
  it('cuts a script written without spaces into its words, each where it stands', () => {
    const cut = (text: string) => {
      const words = wordsAt(text)
      expect(words.length).toBeGreaterThan(1)
      expect(words.map((w) => w.word)).toEqual(words.map((w) => foldWord(text.slice(w.start, w.end))))
      expect(words.every((w, i) => w.end > w.start && w.start >= (words[i - 1]?.end ?? 0))).toBe(true)
      return words
    }
    cut('東京タワーに行く')
    cut('ภาษาไทยง่าย')
    // A run mixing two: the Latin words, a digit after a letter and a fraction stand as written, around the cut run.
    const mixed = cut('Tokyo 東京タワー x² ½ cup')
    expect(mixed.filter((w) => w.end <= 6 || w.start >= 12)).toEqual([
      { word: 'tokyo', start: 0, end: 5 },
      { word: 'x²', start: 12, end: 14 },
      { word: '½', start: 15, end: 16 },
      { word: 'cup', start: 17, end: 20 },
    ])
    expect(mixed.filter((w) => w.start >= 6 && w.end <= 11).map((w) => w.word).join('')).toBe('東京タワー')
  })

  it('reads a word under three letters by its beginning alone', () => {
    expect(wordVariants('da')).toEqual([])
    expect(wordVariants('reuniao')).toContain('reunioes')
    expect(wordVariants('reunioes')).toContain('reuniao')
    expect(wordVariants('projeto')).toEqual(expect.arrayContaining(['projecto', 'projectos']))
  })

  it('finds a typed word one edit from another', () => {
    const near = editsOf('lusomra')
    expect(near).toContain('lusomar')
    expect(near).not.toContain('lusomra')
    expect(editsOf('東京')).toEqual([])
  })

  it('holds the words of a name in order, each whole, for "contains exactly"', () => {
    expect(holdsInOrder(searchWords('o pedido da Marta'), searchWords('pedido da marta'))).toBe(true)
    expect(holdsInOrder(searchWords('o pedido da Marta'), searchWords('pedido marta'))).toBe(false)
    expect(holdsInOrder(searchWords('Mariana'), searchWords('ana'))).toBe(false)
  })
})

describe('a list held in memory, ranked by the rule', () => {
  const names = ['Lusomar', 'Marta Miranda', 'Marina', 'Projecto novo', 'Multibanco', 'Mariana Lopes']
  const ranked = (query: string, room?: number) => rankByWords(names, query, (n) => n, room).map((r) => [r.item, r.match])

  it('puts a name named exactly first, then those named from it, then the rest', () => {
    expect(ranked('marina')).toEqual([['Marina', WordMatch.Exactly]])
    expect(ranked('mari')).toEqual([['Marina', WordMatch.NamedFrom], ['Mariana Lopes', WordMatch.NamedFrom]])
    expect(ranked('miranda')).toEqual([['Marta Miranda', WordMatch.EveryWord]])
    expect(ranked('marta mir')).toEqual([['Marta Miranda', WordMatch.NamedFrom]])
  })

  it('takes a typo and a word inside another when the list has room', () => {
    expect(ranked('lusomra')).toEqual([['Lusomar', WordMatch.Typo]])
    expect(ranked('sofie')).toEqual([['Marta Miranda', WordMatch.Typo]])
    expect(ranked('banco')).toEqual([['Multibanco', WordMatch.Inside]])
    // A respelling finds the name; named from what's typed reads the words as written.
    expect(ranked('projeto')).toEqual([['Projecto novo', WordMatch.EveryWord]])
    expect(ranked('banco', 0)).toEqual([])
  })

  it('keeps every item, in its order, when nothing is typed', () => {
    expect(rankByWords(names, '  ', (n) => n).map((r) => r.item)).toEqual(names)
  })
})

describe('items with several names, ranked by the best', () => {
  // An emoji's names: its label in your language, in another, then its keywords.
  const items = [
    { e: '😉', names: ['piscar o olho', 'winking face', 'flirt heart wink'] },
    { e: '❤️', names: ['coração vermelho', 'red heart', 'heart love'] },
    { e: '♥️', names: ['naipe de copas', 'heart suit', 'card game'] },
    { e: '🐈', names: ['gato', 'cat', 'pet'] },
  ]
  const cut = items.map((i) => ({ ...i, words: i.names.map(searchWords) }))
  const ranked = (query: string, room?: number) => rankByNames(cut, query, (i) => i.words, room).map((r) => [r.item.e, r.match])

  it('ranks by the first name that matches, then by how, then by the list', () => {
    expect(ranked('heart')).toEqual([['♥️', WordMatch.NamedFrom], ['❤️', WordMatch.EveryWord], ['😉', WordMatch.EveryWord]])
    expect(ranked('coracao')).toEqual([['❤️', WordMatch.NamedFrom]])
    expect(ranked('gato')).toEqual([['🐈', WordMatch.Exactly]])
  })

  it('puts a typo after every match, asking all the names', () => {
    expect(ranked('gaot')).toEqual([['🐈', WordMatch.Typo]])
    expect(ranked('gaot', 0)).toEqual([])
  })

  it('with one name, is rankByWords', () => {
    const names = ['Lusomar', 'Marta Miranda', 'Marina', 'Multibanco', 'Mariana Lopes']
    for (const q of ['mari', 'miranda', 'lusomra', 'banco', '', 'zz']) {
      expect(rankByNames(names, q, (n) => [searchWords(n)])).toEqual(rankByWords(names, q, (n) => n))
    }
  })
})

describe('where a text shows what was typed', () => {
  const marks = (text: string, query: string, near?: string[]) => matchRanges(text, query, near).map(([a, b]) => text.slice(a, b))

  it('marks as much of each word as was typed', () => {
    expect(marks('Noemi Sandoval', 'noe')).toEqual(['Noe'])
    expect(marks('Ação rápida', 'acao rap')).toEqual(['Ação ráp'])
    expect(marks('Lusomar e o porto', 'porto lusom')).toEqual(['Lusom', 'porto'])
  })

  it('marks the typed words found in order as one run, short words with them', () => {
    expect(marks('o pedido da Marta', 'pedido da sof')).toEqual(['pedido da Sof'])
    expect(marks('o pedido da Marta', 'da')).toEqual(['da'])
  })

  it('marks what the marks marked before the rule (2026-10-13, 15 and 20)', () => {
    const text = 'Reuniões de equipa: a reunião de 16 de outubro'
    expect(marks(text, 'reunião outubro')).toEqual(['Reuniões', 'reunião', 'outubro'])
    expect(marks(text, '')).toEqual([])
    // "a" and "de" say nothing beside "reunião"; alone, they are the query.
    expect(marks('a reunião de equipa', 'reunião de')).toEqual(['reunião de'])
    expect(marks('a equipa da reunião', 'a reunião')).toEqual(['reunião'])
    expect(marks('a reunião de equipa', 'de')).toEqual(['de'])
    expect(marks('Plan the trip', 'planned trips')).toEqual(['trip'])
    // A query of four words, the second of one letter: the "é" is part of the highlight.
    expect(marks('Porque é que troquei de arrumar fotos em caixas', 'porque é que troquei')).toEqual(['Porque é que troquei'])
    expect(marks('escrevo mais, porque troquei de ter dúvidas', 'porque é que troquei')).toEqual(['porque', 'troquei'])
    // As much of a name as was typed (2026-10-20), accents and case aside.
    expect(marks('Noemi Sandoval', 'noemi san')).toEqual(['Noemi San'])
    expect(marks('Noemi Sandoval', 'n')).toEqual(['N'])
    expect(marks('Reunião de equipa', 'REUNIAO')).toEqual(['Reunião'])
    expect(marks('Noémia', 'noem')).toEqual(['Noém'])
    expect(marks('📔 Diário', 'dia')).toEqual(['Diá'])
  })

  it('marks a plural, a respelling and a typo whole, and a word inside another', () => {
    expect(marks('Reuniões de equipa', 'reunião')).toEqual(['Reuniões'])
    expect(marks('O projecto', 'projeto')).toEqual(['projecto'])
    expect(marks('Lusomar', 'lusomra', ['lusomar'])).toEqual(['Lusomar'])
    expect(marks('referências Multibanco', 'banco')).toEqual(['banco'])
  })
})

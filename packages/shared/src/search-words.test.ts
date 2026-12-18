import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  WordMatch,
  editsOf,
  foldWord,
  holdsInOrder,
  holdsRun,
  isNearMatch,
  singularForms,
  startsWithWords,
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
    expect(ranked('marte')).toEqual([['Marta Miranda', WordMatch.Typo]])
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
    expect(marks('o pedido da Marta', 'pedido da mar')).toEqual(['pedido da Mar'])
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

// The rule's edges, each held by a case of its own (S6, S8 to S11 of the test
// audit): the fixture's cases reach few of them.
describe('the respelling table, written here and in the phone', () => {
  const pairsOf = (source: string, pair: RegExp) => [...source.matchAll(pair)].map((m) => `${m[1] ?? ''} ${m[2] ?? ''}`)
  const ts = pairsOf(readFileSync(new URL('./search-words.ts', import.meta.url), 'utf8'), /\['([a-z]+)', '([a-z]*)'\]/g).filter((p) => !/^(oes|aes|ais|eis|ois|uis|ns|ies|es|s) /.test(p))
  const swift = pairsOf(readFileSync(new URL('../../mobile/Aleph/SearchWords.swift', import.meta.url), 'utf8'), /\("([a-z]+)", "([a-z]*)"\)/g)

  it('holds the same 74 pairs in both copies, in the same order', () => {
    expect(ts).toHaveLength(74)
    expect(swift).toEqual(ts)
  })

  it('gives each word its other spelling, both ways', () => {
    for (const pair of ts) {
      const [old, current] = pair.split(' ') as [string, string]
      expect(wordVariants(old), pair).toContain(current)
      expect(wordVariants(current), pair).toContain(old)
    }
  })
})

describe('a typo’s neighbours', () => {
  it('holds a letter dropped, added and replaced, beside a swap', () => {
    const near = editsOf('cat')
    expect(near).toEqual(expect.arrayContaining(['at', 'ct', 'ca']))
    expect(near).toEqual(expect.arrayContaining(['cart', 'cats', 'acat', 'c9at']))
    expect(near).toEqual(expect.arrayContaining(['cot', 'bat', 'ca7']))
    expect(near).toContain('act')
    expect(near).not.toContain('cat')
  })

  it('takes a digit, and leaves a word with another letter alone', () => {
    expect(editsOf('a1')).toEqual(expect.arrayContaining(['a', '1a', 'a2', 'b1', 'a1b']))
    expect(editsOf('cañon')).toEqual([])
  })
})

describe('the tiers a list ranks by', () => {
  it('holds the typed words in order only when they sit side by side, the last begun', () => {
    expect(holdsRun(['a', 'x', 'b'], ['a', 'b'])).toBe(false)
    expect(holdsRun(['a', 'bc'], ['a', 'b'])).toBe(true)
    expect(holdsRun(['ab', 'c'], ['a', 'c'])).toBe(false)
    expect(holdsRun(['a'], [])).toBe(false)
  })

  it('names a text from its first words: the earlier typed words whole, the last begun', () => {
    expect(startsWithWords(['marta', 'miranda'], ['marta', 'mir'])).toBe(true)
    expect(startsWithWords(['marta', 'miranda'], ['marte', 'mir'])).toBe(false)
    expect(startsWithWords(['x', 'marta', 'miranda'], ['marta', 'mir'])).toBe(false)
    expect(startsWithWords(['marta'], ['marta', 'mir'])).toBe(false)
  })

  it('finds no match in a name shorter than the query, and throws on none', () => {
    expect(wordMatchOf(['marta'], typedWords('marta miranda'))).toBeNull()
    expect(wordMatchOf(['marta', 'miranda'], typedWords('marta miranda'))).toBe(WordMatch.Exactly)
  })

  it('counts a typo and a word inside another as near, and nothing else', () => {
    expect(isNearMatch(WordMatch.Typo)).toBe(true)
    expect(isNearMatch(WordMatch.Inside)).toBe(true)
    for (const kind of [WordMatch.Exactly, WordMatch.NamedFrom, WordMatch.InOrder, WordMatch.EveryWord]) expect(isNearMatch(kind)).toBe(false)
  })

  it('lists a near match after the matches, whatever the number of names each item holds', () => {
    const items = [{ id: 'one', names: [['aporto']] }, { id: 'two', names: [['zz'], ['aportox']] }, { id: 'exact', names: [['porto']] }]
    const ranked = rankByNames(items, 'porto', (i) => i.names)
    expect(ranked[0]).toEqual({ item: items[2], match: WordMatch.Exactly })
    expect(ranked.slice(1).map((r) => r.match)).toEqual([WordMatch.Inside, WordMatch.Inside])
    expect(ranked.slice(1).map((r) => r.item.id).sort()).toEqual(['one', 'two'])
  })

  it('keeps the list’s own order between equals', () => {
    expect(rankByWords(['b x', 'a x', 'c x'], 'x', (n) => n).map((r) => r.item)).toEqual(['b x', 'a x', 'c x'])
  })
})

describe('where a text shows what was typed, at its edges', () => {
  const marks = (text: string, query: string) => matchRanges(text, query).map(([a, b]) => text.slice(a, b))

  it('marks the typed run, and its words again elsewhere', () => {
    expect(marks('ana maria e ana', 'ana maria')).toEqual(['ana maria', 'ana'])
  })

  it('takes an accent typed as a mark after the last letter into the match', () => {
    expect(marks('cafe\u0301 bom', 'cafe')).toEqual(['cafe\u0301'])
  })

  it('marks the letters typed inside a word that starts with none of them', () => {
    expect(marks('subtitulo', 'titu')).toEqual(['titu'])
    expect(marks('subtitulo', 'tit')).toEqual(['tit'])
  })

  it('marks a word of under three letters only inside the run, beside a longer one', () => {
    expect(marks('a casa de marta e de ana', 'de marta')).toEqual(['de marta'])
    expect(marks('rio grande rio', 'rio grande')).toEqual(['rio grande', 'rio'])
  })
})

describe('plurals at their edges', () => {
  it('reads a stem of two letters, and none of one', () => {
    expect(wordVariants('bens')).toContain('bem')
    expect(wordVariants('bem')).toContain('bens')
    expect(singularForms('ens')).toEqual(['ens'])
  })

  it('takes an ending only where the word ends in it', () => {
    expect(wordVariants('animal')).toEqual(['animais', 'animals'])
    expect(wordVariants('alert')).toEqual(['alerts'])
    expect(wordVariants('sky')).toEqual(['skies', 'skys'])
    expect(wordVariants('day')).toEqual(['days'])
  })

  it('reads -uis, and the old spelling of a singular whose plural is in no pair', () => {
    expect(wordVariants('azuis')).toContain('azul')
    expect(wordVariants('azul')).toContain('azuis')
    expect(wordVariants('directores')).toEqual(expect.arrayContaining(['director', 'diretor']))
  })
})

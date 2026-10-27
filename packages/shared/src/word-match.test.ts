import { describe, expect, it } from 'vitest'
import { sameWord } from './search-words.js'
import { nameStartRange, phraseRanges, sharedWordRanges, sharedWordShare } from './word-match.js'

describe('the words a result shares with a query', () => {
  it('match with accents and case ignored', () => {
    expect(sameWord('Reunião', 'reuniao')).toBe(true)
    expect(sameWord('CAFÉ', 'cafe')).toBe(true)
  })

  it('match a plural to its singular, in Portuguese and English', () => {
    for (const [a, b] of [
      ['reuniões', 'reunião'],
      ['mãos', 'mão'],
      ['alemães', 'alemão'],
      ['animais', 'animal'],
      ['papéis', 'papel'],
      ['lençóis', 'lençol'],
      ['nuvens', 'nuvem'],
      ['flores', 'flor'],
      ['vozes', 'voz'],
      ['casas', 'casa'],
      ['cities', 'city'],
      ['boxes', 'box'],
      ['notes', 'note'],
      ['reuniões', 'reuniões'],
    ]) expect(sameWord(a!, b!), `${a} ~ ${b}`).toBe(true)
  })

  it('never match a word another merely starts like', () => {
    for (const [a, b] of [
      ['notes', 'not'],
      ['mais', 'mal'],
      ['reis', 're'],
      ['reunião', 'reun'],
      ['class', 'clas'],
      ['casa', 'caso'],
    ]) expect(sameWord(a!, b!), `${a} ≁ ${b}`).toBe(false)
  })

  it('are found where the text holds them, each word whole', () => {
    const text = 'Reuniões de equipa: a reunião de 16 de outubro'
    const ranges = sharedWordRanges(text, 'reunião outubro')
    expect(ranges.map(([s, e]) => text.slice(s, e))).toEqual(['Reuniões', 'reunião', 'outubro'])
    expect(sharedWordRanges(text, '')).toEqual([])
    // "a" and "de" say nothing beside "reunião"; alone, they are the query.
    expect(sharedWordRanges('a reunião de equipa', 'reunião de').map(([s, e]) => 'a reunião de equipa'.slice(s, e))).toEqual(['reunião de'])
    expect(sharedWordRanges('a equipa da reunião', 'a reunião').map(([s, e]) => 'a equipa da reunião'.slice(s, e))).toEqual(['reunião'])
    expect(sharedWordRanges('a reunião de equipa', 'de').map(([s, e]) => 'a reunião de equipa'.slice(s, e))).toEqual(['de'])
    expect(sharedWordRanges('Plan the trip', 'planned trips').map(([s, e]) => 'Plan the trip'.slice(s, e))).toEqual(['trip'])
  })
})

describe('the share of the query a text holds', () => {
  it('counts words of three letters or more, a plural aside', () => {
    expect(sharedWordShare('Reunião de equipa', 'reuniões da equipa')).toBe(1)
    expect(sharedWordShare('A Ximena ta com febre', 'a Ximena está doente')).toBeCloseTo(1 / 3)
    expect(sharedWordShare('anything', 'a de em')).toBe(0)
  })
})

describe('the query found whole', () => {
  const marked = (text: string, query: string) => sharedWordRanges(text, query).map(([s, e]) => text.slice(s, e))

  it('is a run of its words in order, accents, case and a plural aside', () => {
    const title = 'Porque é que deixei de organizar notas em pastas'
    expect(phraseRanges(title, 'porque é que deixei').map(([s, e]) => title.slice(s, e))).toEqual(['Porque é que deixei'])
    expect(phraseRanges(title, 'porque e que deixei')).toHaveLength(1)
    expect(phraseRanges('organizar as notas', 'organizar notas')).toEqual([])
    // A one-word query is no phrase: its word is its match.
    expect(phraseRanges(title, 'pastas')).toEqual([])
  })

  it('is marked whole, its short words too, beside the words found alone', () => {
    // Your words of 2026-10-15: the "é" was left out of the highlight.
    expect(marked('Porque é que deixei de organizar notas em pastas', 'porque é que deixei')).toEqual(['Porque é que deixei'])
    expect(marked('escrevo mais, porque deixei de ter dúvidas', 'porque é que deixei')).toEqual(['porque', 'deixei'])
  })
})

describe('a name the query starts', () => {
  const run = (text: string, query: string) => {
    const r = nameStartRange(text, query)
    return r === null ? null : text.slice(r[0], r[1])
  }

  it('is the text from its first word to as much of the last as was typed', () => {
    expect(run('Noemi Sandoval', 'noe')).toBe('Noe')
    expect(run('Noemi Sandoval', 'noemi san')).toBe('Noemi San')
    expect(run('Noemi Sandoval', 'n')).toBe('N')
  })

  it('reads accents and case aside, and keeps the word as written', () => {
    expect(run('Reunião de equipa', 'REUNIAO')).toBe('Reunião')
    expect(run('Noémia', 'noem')).toBe('Noém')
    expect(run('📔 Diário', 'dia')).toBe('Diá')
  })

  it('is none where a word before the last differs, or the text starts elsewhere', () => {
    expect(run('Noemi Sandoval', 'noe san')).toBeNull()
    expect(run('Noemi Sandoval', 'sandoval')).toBeNull()
    expect(run('A note on Noemi', 'noemi')).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { sameWord } from './search-words.js'
import { phraseRanges, sharedWordShare } from './word-match.js'
import { present } from './present.js'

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
    ]) expect(sameWord(present(a), present(b)), `${String(a)} ~ ${String(b)}`).toBe(true)
  })

  it('never match a word another merely starts like', () => {
    for (const [a, b] of [
      ['notes', 'not'],
      ['mais', 'mal'],
      ['reis', 're'],
      ['reunião', 'reun'],
      ['class', 'clas'],
      ['casa', 'caso'],
    ]) expect(sameWord(present(a), present(b)), `${String(a)} ≁ ${String(b)}`).toBe(false)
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
  it('is a run of its words in order, accents, case and a plural aside', () => {
    const title = 'Porque é que troquei de arrumar fotos em caixas'
    expect(phraseRanges(title, 'porque é que troquei').map(([s, e]) => title.slice(s, e))).toEqual(['Porque é que troquei'])
    expect(phraseRanges(title, 'porque e que troquei')).toHaveLength(1)
    expect(phraseRanges('arrumar as fotos', 'arrumar fotos')).toEqual([])
    // A one-word query is no phrase: its word is its match.
    expect(phraseRanges(title, 'caixas')).toEqual([])
  })
})

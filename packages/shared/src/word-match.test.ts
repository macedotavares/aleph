import { describe, expect, it } from 'vitest'
import { sameWord, sharedWordRanges } from './word-match.js'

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
    expect(sharedWordRanges('Plan the trip', 'planned trips').map(([s, e]) => 'Plan the trip'.slice(s, e))).toEqual(['trip'])
  })
})

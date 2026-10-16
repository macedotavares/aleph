// Cmd+F's one list (docs/plans/s3-search-box.md, "One list"): a block named
// what was typed first, then meaning lifted by the query's words, the tail
// far below the best left out; with no vector, the text search's order.

import { describe, expect, it } from 'vitest'
import { PHRASE_LIFT, rankOneList, SCORE_MARGIN, WORD_LIFT, type RankCandidate } from './search-rank.js'

const c = (id: string, cosine: number | null, words = 0, extra: Partial<RankCandidate> = {}): RankCandidate =>
  ({ id, cosine, words, phrase: 0, tagged: false, pinned: false, textRank: null, ...extra })

describe('one list', () => {
  it('ranks by meaning, lifted by the words a result holds', () => {
    // b is closer in meaning; a holds every word, which lifts it past.
    expect(rankOneList([c('b', 0.85), c('a', 0.8, 1)], 10)).toEqual(['a', 'b'])
    expect(0.8 + WORD_LIFT).toBeGreaterThan(0.85)
  })

  it('puts a block named what was typed first, whatever its score', () => {
    const named = c('named', 0.5, 1, { pinned: true, textRank: 0 })
    expect(rankOneList([c('close', 0.9, 1), named], 10)).toEqual(['named', 'close'])
  })

  it('leaves out what scores too far below the best', () => {
    const list = rankOneList([c('best', 0.9), c('near', 0.9 - SCORE_MARGIN + 0.01), c('far', 0.9 - SCORE_MARGIN - 0.01)], 10)
    expect(list).toEqual(['best', 'near'])
  })

  it('scores a block with no vector yet as the lowest that has one', () => {
    // `new` scores as b, the lowest with a vector, lifted by half its words: 0.93.
    expect(rankOneList([c('new', null, 0.5, { textRank: 0 }), c('a', 0.9), c('b', 0.88)], 10)).toEqual(['new', 'a', 'b'])
  })

  it("keeps the text search's order when no block has a vector", () => {
    expect(rankOneList([c('second', null, 0, { textRank: 1 }), c('first', null, 0, { textRank: 0 })], 10)).toEqual(['first', 'second'])
  })

  it('lifts the query found whole, its own text most, and lets a tag break a tie', () => {
    // Your search of 2026-10-15, "porque é que deixei": a long sentence
    // holding its words scored closer in meaning than the tagged node named
    // by them; the phrase puts the node first.
    const sentence = c('sentence', 0.86, 1)
    const node = c('node', 0.83, 1, { phrase: 1, tagged: true })
    expect(rankOneList([sentence, node], 10)).toEqual(['node', 'sentence'])
    expect(0.83 + PHRASE_LIFT).toBeGreaterThan(0.86)
    // Found in a note alone, half the lift.
    expect(rankOneList([c('title', 0.8, 1, { phrase: 1 }), c('note', 0.8, 1, { phrase: 0.5 })], 10)).toEqual(['title', 'note'])
    // A tie: the tagged result first, whatever the text search's order.
    expect(rankOneList([c('plain', 0.8, 1, { textRank: 0 }), c('tagged', 0.8, 1, { tagged: true, textRank: 1 })], 10)).toEqual(['tagged', 'plain'])
  })

  it('stops at the limit', () => {
    expect(rankOneList([c('a', 0.9), c('b', 0.89), c('c', 0.88)], 2)).toEqual(['a', 'b'])
  })
})

// What the semantic worker keeps of its answers, and which a pass names
// (EA9, docs/plans/ea9-semantic-index-by-change.md, §4): an answer whose
// list a changed vector could enter, change or leave, and no other.

import { describe, expect, it } from 'vitest'
import { KeptAnswers } from './answers.js'
import { present } from '@aleph/shared'

const unit = (...xs: number[]) => {
  const n = Math.hypot(...xs)
  return Float32Array.from(xs, (x) => x / n)
}
const PAGE = unit(1, 0, 0)
const vectors = new Map<string, Float32Array>([
  ['near', unit(1, 0.1, 0)],
  ['far', unit(0, 0, 1)],
  ['hit', unit(1, 0.3, 0)],
  ['row', unit(0, 1, 0)],
])
const vectorOf = (id: string) => vectors.get(id)
const none = new Set<string>()

/** A page whose Related listed `hit` and one more, full at two, its last at 0.9. */
function kept(): KeptAnswers {
  const answers = new KeptAnswers()
  answers.keepRelated('page', PAGE, [['row']], [{ blockId: 'hit', score: 0.95 }, { blockId: 'other', score: 0.9 }], 2)
  answers.keepPool('travel', PAGE, [{ blockId: 'hit', score: 0.95 }], 1)
  return answers
}

describe('the kept answers', () => {
  it('name an answer a changed vector scores into', () => {
    expect(kept().named(new Set(['near']), vectorOf, none)).toEqual({ related: ['page'], queries: ['travel'] })
  })

  it('name none a changed vector scores below', () => {
    expect(kept().named(new Set(['far']), vectorOf, none)).toEqual({ related: [], queries: [] })
  })

  it('name an answer whose hit changed or went, whatever its score', () => {
    vectors.set('hit', unit(0, 0, 1))
    try {
      expect(kept().named(new Set(['hit']), vectorOf, none)).toEqual({ related: ['page'], queries: ['travel'] })
      expect(kept().named(new Set(['other']), () => undefined, none).related).toEqual(['page'])
    } finally {
      vectors.set('hit', unit(1, 0.3, 0))
    }
  })

  it("name a page whose own vector or a row's changed, or a row it gained", () => {
    expect(kept().named(new Set(['page']), vectorOf, none).related).toEqual(['page'])
    expect(kept().named(new Set(['row']), vectorOf, none).related).toEqual(['page'])
    expect(kept().named(new Set(['far']), vectorOf, new Set(['page'])).related).toEqual(['page'])
  })

  it('name everything a list with room left could take', () => {
    const answers = new KeptAnswers()
    answers.keepPool('travel', PAGE, [{ blockId: 'hit', score: 0.95 }], 5)
    expect(answers.named(new Set(['far']), vectorOf, none).queries).toEqual(['travel'])
  })

  it('name an answer kept before there was anything to rank, at any change', () => {
    const answers = new KeptAnswers()
    answers.keepRelated('new page', null, [], [], 10)
    answers.keepPool('travel', null, [], 1000)
    expect(answers.named(new Set(['far']), vectorOf, none)).toEqual({ related: ['new page'], queries: ['travel'] })
  })

  it('answer a pool as kept until a pass names it, and keep its vector after', () => {
    const answers = kept()
    expect(answers.pool('travel', 1)).toEqual({ hits: [{ blockId: 'hit', score: 0.95 }], vector: PAGE })
    // Another limit is another answer.
    expect(present(answers.pool('travel', 5)).hits).toBeNull()
    expect(answers.pool('gardening', 1)).toBeNull()
    // A pass that leaves it as it was keeps it current.
    answers.named(new Set(['far']), vectorOf, none)
    expect(present(answers.pool('travel', 1)).hits).not.toBeNull()
    // One that names it: searched again, with no model call.
    answers.named(new Set(['near']), vectorOf, none)
    expect(answers.pool('travel', 1)).toEqual({ hits: null, vector: PAGE })
    // And a whole pass's end names every one.
    const again = kept()
    again.all()
    expect(present(again.pool('travel', 1)).hits).toBeNull()
  })

  it('keep the answers asked last, and name them all at a whole pass end', () => {
    const answers = new KeptAnswers()
    for (let i = 0; i < 70; i++) answers.keepRelated(`page ${i}`, PAGE, [], [], 1)
    expect(answers.all().related).toHaveLength(64)
    expect(answers.all().related[0]).toBe('page 6')
    expect(new KeptAnswers().empty).toBe(true)
  })
})

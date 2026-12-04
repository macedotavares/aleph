import { describe, expect, it } from 'vitest'
import { bucketOf, DOCUMENT_BUCKETS, entryOrigin, entryOutranks, PLACE_GROUPS, placeGroup, type DocumentEntry } from './document.js'

describe('the document’s buckets', () => {
  it('hash an id as FNV-1a does, which the phone computes alike', () => {
    // Published test vectors of 32-bit FNV-1a: with a modulus of 2^32 the bucket is the hash.
    expect(bucketOf('', 2 ** 32)).toBe(0x811c9dc5)
    expect(bucketOf('a', 2 ** 32)).toBe(0xe40c292c)
    expect(bucketOf('foobar', 2 ** 32)).toBe(0xbf9cf968)
  })

  it('fall in the document’s 4,096 buckets unless asked for fewer', () => {
    for (const id of ['a', 'foobar', '019a0000-0000-7000-8000-000000000001']) {
      expect(bucketOf(id)).toBeLessThan(DOCUMENT_BUCKETS)
      expect(bucketOf(id)).toBe(bucketOf(id, DOCUMENT_BUCKETS))
      expect(bucketOf(id, 7)).toBeLessThan(7)
    }
  })

  it('group the Graph’s places by the bucket’s share of 64 groups', () => {
    for (const id of ['a', 'foobar', '019a0000-0000-7000-8000-000000000001']) {
      expect(placeGroup(id)).toBe(Math.floor(bucketOf(id) / (DOCUMENT_BUCKETS / PLACE_GROUPS)))
      expect(placeGroup(id)).toBeLessThan(PLACE_GROUPS)
    }
  })
})

describe('the entries of a child list', () => {
  it('continue the place a move started from: the first origin, the move’s own from, or the parent', () => {
    expect(entryOrigin({ b: 'x' }, 'parent')).toBe('parent')
    expect(entryOrigin({ b: 'x', from: 'old' }, 'parent')).toBe('old')
    expect(entryOrigin({ b: 'x', from: 'second', o: 'first' }, 'parent')).toBe('first')
  })

  it('rank a move above a place never moved, and of two moves the later, then the greater device', () => {
    const never: DocumentEntry = { b: 'x' }
    const early: DocumentEntry = { b: 'x', from: 'p', t: 100, p: 'phone' }
    const late: DocumentEntry = { b: 'x', from: 'p', t: 200, p: 'desk' }
    const sameTime: DocumentEntry = { b: 'x', from: 'p', t: 100, p: 'tablet' }
    expect(entryOutranks(early, never)).toBe(true)
    expect(entryOutranks(never, early)).toBe(false)
    expect(entryOutranks(never, { b: 'y' })).toBe(false)
    expect(entryOutranks(late, early)).toBe(true)
    expect(entryOutranks(early, late)).toBe(false)
    expect(entryOutranks(sameTime, early)).toBe(true)
    expect(entryOutranks(early, sameTime)).toBe(false)
    expect(entryOutranks(early, { ...early })).toBe(false)
    expect(entryOutranks({ b: 'x', from: 'p', t: 100 }, { b: 'x', from: 'p', t: 100, p: 'phone' })).toBe(false)
  })
})

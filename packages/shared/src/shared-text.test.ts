import { describe, expect, it } from 'vitest'
import { ZWSP } from './org-code.js'
import { PILL_CHAR, fromSharedText, sharedOffset, sharedRowOfDelta, spliceOf, toSharedText, visibleOffset, type SharedRowText } from './shared-text.js'

const ID_A = '11111111-1111-4111-8111-111111111111'
const ID_B = '22222222-2222-4222-8222-222222222222'

/** The shared text of a row that is meant to be shareable. */
function shareable(content: string): SharedRowText {
  const row = toSharedText(content)
  if (row === null) throw new Error(`not shareable: ${content}`)
  return row
}

describe('toSharedText and fromSharedText', () => {
  it('reads plain text with no pills', () => {
    expect(toSharedText('Buy oat milk')).toEqual({ text: 'Buy oat milk', pills: [] })
    expect(toSharedText('')).toEqual({ text: '', pills: [] })
  })

  it('reads a mention as one placeholder character and a pill', () => {
    expect(toSharedText(`Ask [[id:${ID_A}][Maya]] today`)).toEqual({
      text: `Ask ${PILL_CHAR} today`,
      pills: [{ at: 4, id: ID_A, label: 'Maya' }],
    })
  })

  it('drops a literal placeholder character from the text', () => {
    expect(toSharedText(`a${PILL_CHAR}b`)).toEqual({ text: 'ab', pills: [] })
  })

  it.each([
    ['plain text', 'Plan the garden'],
    ['text with square brackets', 'Pack [tent] and [[not a link]] and a trailing ]'],
    ['one mention', `Call [[id:${ID_A}][Maya]] back`],
    ['two mentions', `[[id:${ID_A}][Maya]] and [[id:${ID_B}][Orchard notes]], then done`],
    ['two mentions in a row', `[[id:${ID_A}][Maya]][[id:${ID_B}][Orchard]]`],
    ['a mention with brackets in its label', `See [[id:${ID_A}][Q1 [draft]${ZWSP}]]`],
  ])('round trips %s', (_name, content) => {
    expect(fromSharedText(shareable(content))).toBe(content)
  })

  it('writes text typed beside a pill', () => {
    const typed: SharedRowText = { text: `Ask x${PILL_CHAR}y`, pills: [{ at: 5, id: ID_A, label: 'Maya' }] }
    expect(fromSharedText(typed)).toBe(`Ask x[[id:${ID_A}][Maya]]y`)
  })

  it('drops a placeholder that has no pill', () => {
    expect(fromSharedText({ text: `a${PILL_CHAR}b`, pills: [] })).toBe('ab')
  })

  it.each([
    ['bold', 'a *bold* word'],
    ['italic', 'an /italic/ word'],
    ['inline code', 'run ~npm test~ now'],
    ['a web link', 'see [[https://example.com/page][the page]]'],
    ['a file chip', 'open [[file:assets/plan.pdf][plan]]'],
    ['a formula in a sentence', 'total {=1+2} here'],
    ['emphasis on a mention', `*[[id:${ID_A}][Maya]]*`],
  ])('returns null for a row with %s', (_name, content) => {
    expect(toSharedText(content)).toBeNull()
  })
})

describe('sharedRowOfDelta', () => {
  it('reads each placeholder under a pill mark as a mention, two neighbours given as one piece included', () => {
    const mark = { pill: { id: ID_A, label: 'Tent' } }
    const delta = [{ insert: 'Pack ' }, { insert: PILL_CHAR + PILL_CHAR, attributes: mark }, { insert: ' now' + PILL_CHAR }, { retain: 2 }]
    expect(sharedRowOfDelta(delta)).toEqual({
      text: `Pack ${PILL_CHAR}${PILL_CHAR} now${PILL_CHAR}`,
      pills: [
        { at: 5, id: ID_A, label: 'Tent' },
        { at: 6, id: ID_A, label: 'Tent' },
      ],
    })
  })
})

describe('offsets', () => {
  // "Hi " + pill "Maya" (4 on screen, 1 shared) + " ok": shared 3 + 1 + 3 = 7 characters, 10 on screen.
  const row: SharedRowText = { text: `Hi ${PILL_CHAR} ok`, pills: [{ at: 3, id: ID_A, label: 'Maya' }] }

  it('maps visible to shared before, inside and after a pill', () => {
    expect(sharedOffset(row, 0)).toBe(0)
    expect(sharedOffset(row, 3)).toBe(3)
    expect(sharedOffset(row, 4)).toBe(4)
    expect(sharedOffset(row, 5)).toBe(4)
    expect(sharedOffset(row, 6)).toBe(4)
    expect(sharedOffset(row, 7)).toBe(4)
    expect(sharedOffset(row, 8)).toBe(5)
    expect(sharedOffset(row, 10)).toBe(7)
  })

  it('maps shared to visible before, at and after a pill', () => {
    expect(visibleOffset(row, 0)).toBe(0)
    expect(visibleOffset(row, 3)).toBe(3)
    expect(visibleOffset(row, 4)).toBe(7)
    expect(visibleOffset(row, 5)).toBe(8)
    expect(visibleOffset(row, 7)).toBe(10)
  })

  it('clamps to the text', () => {
    expect(sharedOffset(row, -2)).toBe(0)
    expect(sharedOffset(row, 99)).toBe(7)
    expect(visibleOffset(row, -2)).toBe(0)
    expect(visibleOffset(row, 99)).toBe(10)
  })

  it('counts two pills, and sorts them if they come unsorted', () => {
    const two: SharedRowText = {
      text: `${PILL_CHAR}-${PILL_CHAR}`,
      pills: [
        { at: 2, id: ID_B, label: 'Orchard' },
        { at: 0, id: ID_A, label: 'Maya' },
      ],
    }
    // Screen: "Maya" 0-4, "-" 4-5, "Orchard" 5-12.
    expect(sharedOffset(two, 4)).toBe(1)
    expect(sharedOffset(two, 5)).toBe(2)
    expect(sharedOffset(two, 9)).toBe(3)
    expect(sharedOffset(two, 12)).toBe(3)
    expect(visibleOffset(two, 1)).toBe(4)
    expect(visibleOffset(two, 2)).toBe(5)
    expect(visibleOffset(two, 3)).toBe(12)
  })

  it('agrees with itself: a shared offset survives the trip to the screen and back', () => {
    for (let shared = 0; shared <= row.text.length; shared++) expect(sharedOffset(row, visibleOffset(row, shared))).toBe(shared)
  })
})

describe('spliceOf', () => {
  it('is null for equal strings', () => {
    expect(spliceOf('same', 'same', 2)).toBeNull()
    expect(spliceOf('', '', null)).toBeNull()
  })

  it('puts an `a` typed into `aaa` where the caret says', () => {
    expect(spliceOf('aaa', 'aaaa', 2)).toEqual({ at: 1, remove: 0, insert: 'a' })
    expect(spliceOf('aaa', 'aaaa', 1)).toEqual({ at: 0, remove: 0, insert: 'a' })
    expect(spliceOf('aaa', 'aaaa', 4)).toEqual({ at: 3, remove: 0, insert: 'a' })
  })

  it('falls back to the common prefix without a caret', () => {
    expect(spliceOf('aaa', 'aaaa', null)).toEqual({ at: 3, remove: 0, insert: 'a' })
    expect(spliceOf('hello world', 'hello big world', null)).toEqual({ at: 6, remove: 0, insert: 'big ' })
  })

  it('finds a deletion at the caret', () => {
    expect(spliceOf('aaaa', 'aaa', 1)).toEqual({ at: 1, remove: 1, insert: '' })
    expect(spliceOf('hello big world', 'hello world', 6)).toEqual({ at: 6, remove: 4, insert: '' })
    expect(spliceOf('hello big world', 'hello world', null)).toEqual({ at: 6, remove: 4, insert: '' })
  })

  it('finds a replacement', () => {
    expect(spliceOf('the cat sat', 'the dog sat', 7)).toEqual({ at: 4, remove: 3, insert: 'dog' })
    expect(spliceOf('abc', 'xyz', null)).toEqual({ at: 0, remove: 3, insert: 'xyz' })
    expect(spliceOf('one two', 'one 2', 5)).toEqual({ at: 4, remove: 3, insert: '2' })
  })

  it('finds a paste, with and without a caret', () => {
    expect(spliceOf('abef', 'abcdef', 4)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('abef', 'abcdef', null)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('', 'pasted', 6)).toEqual({ at: 0, remove: 0, insert: 'pasted' })
  })

  it('ignores a caret that does not fit the change', () => {
    expect(spliceOf('abef', 'abcdef', 1)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('abef', 'abcdef', 99)).toEqual({ at: 2, remove: 0, insert: 'cd' })
    expect(spliceOf('abef', 'abcdef', -1)).toEqual({ at: 2, remove: 0, insert: 'cd' })
  })

  it('applies back to the original text', () => {
    const cases: Array<[string, string, number | null]> = [
      ['aaa', 'aaaa', 2],
      ['hello world', 'hello', 5],
      ['hello', 'hello world', 11],
      ['abcabc', 'abcXabc', 4],
      ['x', '', 0],
      ['', 'x', 1],
    ]
    for (const [before, after, caret] of cases) {
      const s = spliceOf(before, after, caret)
      if (s === null) throw new Error('expected a splice')
      const { at, remove, insert } = s
      expect(before.slice(0, at) + insert + before.slice(at + remove)).toBe(after)
    }
  })

  it('never splits a surrogate pair', () => {
    // 😀 is \ud83d\ude00 and 😁 is \ud83d\ude01: they share a high half.
    expect(spliceOf('a😀b', 'a😁b', null)).toEqual({ at: 1, remove: 2, insert: '😁' })
    expect(spliceOf('a😀b', 'a😀😀b', 5)).toEqual({ at: 3, remove: 0, insert: '😀' })
  })
})

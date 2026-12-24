// A numbered list's numbers (docs/plans/numbered-rows.md): each row's place in
// what the list shows, again from 1 under a group's head, from its index in a
// long list held in part, and carried on from the row the list is under.

import { describe, expect, it } from 'vitest'
import type { Block, BlockView, BlockWithPlacement } from '@aleph/shared'
import { NO_VIEW } from '@aleph/shared'
import type { HeldList } from './held-list.js'
import { listNumbers, numberRule, numbersOffered, numberText, placesDigits, placesOf, placesOfPart } from './row-number.js'
import type { ViewEntry } from './view-rows.js'

function row(id: string, extra: Partial<BlockWithPlacement> = {}): BlockWithPlacement {
  return { block: { id } as Block, placement: { id } as BlockWithPlacement['placement'], placementCount: 1, referenceCount: 0, tags: [], ...extra }
}

const entry = (id: string, index: number): ViewEntry => ({ kind: 'row', item: row(id), index })
const head = (key: string): ViewEntry => ({ kind: 'group', group: { key, label: key, nodeId: null } })

const listed = (kind: string | null, view: Partial<BlockView>) => ({ kind: kind as Block['kind'], view: { ...NO_VIEW, ...view } })

describe("a list's numbers", () => {
  it('counts the rows in the order shown, again from 1 under each head', () => {
    expect([...placesOf([entry('b', 1), entry('a', 0)])]).toEqual([
      ['b', 1],
      ['a', 2],
    ])
    expect([...placesOf([head('x'), entry('a', 0), entry('b', 1), head('y'), entry('c', 2)])]).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 1],
    ])
  })

  it('takes a long list’s numbers from its index, a window far down included', () => {
    const rows = [row('a'), row('b'), row('y'), row('z')]
    const held: HeldList = {
      rows,
      runs: [
        [0, 2],
        [5000, 2],
      ],
      length: 6000,
    }
    const places = placesOfPart(held, [], 0)
    expect(['a', 'b', 'y', 'z'].map((id) => places.get(id))).toEqual([1, 2, 5001, 5002])
    expect(placesDigits([], held, 0)).toBe(4)
  })

  it('counts the drawn rows first, and the held rows past them', () => {
    const held: HeldList = { rows: [row('a')], runs: [[0, 1]], length: 900 }
    const places = placesOfPart(held, [entry('drawn', 0), entry('a', 0)], 1)
    expect([places.get('drawn'), places.get('a')]).toEqual([1, 2])
  })

  it('counts a long grouped list from the group a window starts in, a row made there included', () => {
    const inGroup = (id: string, groupAt: number) => row(id, { view: { rank: 700 + groupAt, group: null, sorted: false, groupAt } })
    const headed = row('h', { view: { rank: 703, group: null, sorted: false, headed: true, groupAt: 0 } })
    const rows = [inGroup('a', 40), row('made'), inGroup('b', 41), headed]
    const places = placesOfPart({ rows, runs: [[700, 4]], length: 2000 }, [], 0)
    expect(['a', 'made', 'b', 'h'].map((id) => places.get(id))).toEqual([41, 42, 42, 1])
  })

  it('carries on from the row above, and starts at 1 where nothing is carried', () => {
    expect(numberText('2', 1)).toBe('2.1')
    expect(numberText('2.1', 10)).toBe('2.1.10')
    expect(numberText(null, 3)).toBe('3')
  })

  it('numbers by the list’s own view, or carries on; a search’s results only by its own; none as tabs, cards or a document', () => {
    expect(numberRule(listed(null, {}), false)).toEqual({ inherit: true, own: false })
    expect(numberRule(listed(null, { numbered: true }), false)).toEqual({ inherit: true, own: true })
    expect(numberRule(listed('search', { numbered: true }), false)).toEqual({ inherit: false, own: true })
    expect(numberRule(listed('search', {}), false)).toEqual({ inherit: false, own: false })
    expect(numberRule(listed(null, { numbered: true, layout: 'tabs' }), false)).toBeNull()
    expect(numberRule(listed(null, { numbered: true, layout: 'cards' }), false)).toBeNull()
    expect(numberRule(listed(null, { numbered: true }), true)).toBeNull()
  })

  it('works its places out only when a number is drawn', () => {
    const entries = [entry('a', 0)]
    const list = listNumbers({ inherit: true, own: false }, 'p', entries, null, 0)
    expect(list?.digits).toBe(1)
    expect(list?.places().get('a')).toBe(1)
    expect(listNumbers(null, 'p', entries, null, 0)).toBeNull()
  })
})

describe('where numbers are offered', () => {
  it('is the outline alone, outside a document: View… and the chip say nothing where no row shows one', () => {
    const laid = (layout: BlockView['layout']): BlockView => ({ ...NO_VIEW, numbered: true, ...(layout === undefined ? {} : { layout }) })
    expect(numbersOffered(laid(undefined), false)).toBe(true)
    expect(numbersOffered(laid('document'), false)).toBe(false)
    expect(numbersOffered(laid('tabs'), false)).toBe(false)
    expect(numbersOffered(laid('cards'), false)).toBe(false)
    // A node inside a document, its own view an outline: its rows read as the document's.
    expect(numbersOffered(laid(undefined), true)).toBe(false)
  })
})

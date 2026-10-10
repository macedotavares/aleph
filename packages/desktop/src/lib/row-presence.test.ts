import { describe, expect, it } from 'vitest'
import type { BlockWithPlacement } from '@aleph/shared'
import { rowPresence } from './row-presence.js'

// Only the ids matter to the diff.
const row = (blockId: string, placementId = `p-${blockId}`) =>
  ({ block: { id: blockId }, placement: { id: placementId } }) as unknown as BlockWithPlacement

const shown = (entries: Record<string, string[]>) => new Map(Object.entries(entries))

describe('rowPresence', () => {
  it('a new row in a list on screen arrives', () => {
    const p = rowPresence(shown({ home: ['p-a', 'p-b'] }), ['home'], [[row('a'), row('n'), row('b')]])
    expect([...p.arriving]).toEqual(['p-n'])
    expect([...p.leaving]).toEqual([])
  })

  it('a row gone from every list leaves', () => {
    const p = rowPresence(shown({ home: ['p-a', 'p-b'] }), ['home'], [[row('a')]])
    expect([...p.leaving]).toEqual(['p-b'])
    expect([...p.arriving]).toEqual([])
  })

  it("a row moved between lists on screen neither arrives nor leaves: it morphs", () => {
    // Tab: b goes under a, into a list that was on screen.
    const p = rowPresence(
      shown({ home: ['p-a', 'p-b'], a: ['p-x'] }),
      ['home', 'a'],
      [[row('a')], [row('x'), row('b')]],
    )
    expect(p.arriving.size).toBe(0)
    expect(p.leaving.size).toBe(0)
  })

  it("the rows of a list that wasn't on screen appear silent", () => {
    // Tab into a closed row opens it: its children were never shown.
    const p = rowPresence(shown({ home: ['p-a', 'p-b'] }), ['home', 'a'], [[row('a')], [row('x'), row('b')]])
    expect(p.arriving.size).toBe(0)
    expect(p.leaving.size).toBe(0)
  })

  it('a row moved to a list off screen leaves', () => {
    const p = rowPresence(shown({ home: ['p-a', 'p-b'] }), ['home'], [[row('a')]])
    expect([...p.leaving]).toEqual(['p-b'])
  })

  it('a split names its new row as still: it arrives without a fade', () => {
    const p = rowPresence(shown({ home: ['p-a'] }), ['home'], [[row('a'), row('tail')]], new Set(['tail']))
    expect(p.arriving.size).toBe(0)
  })

  it('a placement swapped for another in its slot neither leaves nor arrives (a wrapper becoming a clone)', () => {
    // Blur on a pill-only row: W's placement p-w goes, X's new placement
    // p-x stands in its slot.
    const p = rowPresence(
      shown({ home: ['p-a', 'p-w', 'p-b'] }),
      ['home'],
      [[row('a'), row('x', 'p-x'), row('b')]],
      new Set(),
      [['p-w', 'p-x']],
    )
    expect(p.arriving.size).toBe(0)
    expect(p.leaving.size).toBe(0)
  })

  it('a swap named for a row that was not on screen changes nothing', () => {
    const p = rowPresence(shown({ home: ['p-a'] }), ['home'], [[row('a'), row('x', 'p-x')]], new Set(), [['p-w', 'p-x']])
    expect([...p.arriving]).toEqual(['p-x'])
  })

  it('a row a list in another place already showed does not arrive (a clone shown twice)', () => {
    const p = rowPresence(
      shown({ home: ['p-a'], other: ['p-c'] }),
      ['home'],
      [[row('a'), row('c', 'p-c')]],
    )
    expect(p.arriving.size).toBe(0)
  })
})

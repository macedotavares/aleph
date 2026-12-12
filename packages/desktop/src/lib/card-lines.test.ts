// A page's cards through the window by lines (docs/plans/page-layouts.md).
import { describe, expect, it } from 'vitest'
import { cardColumns, cardLines } from './card-lines.js'

type Entry = { kind: 'row'; id: string } | { kind: 'group'; key: string }
const row = (id: string): Entry => ({ kind: 'row', id })
const group = (key: string): Entry => ({ kind: 'group', key })
const shape = (lines: ReturnType<typeof cardLines<Entry>>) => lines.map((l) => (l.kind === 'group' ? `#${l.entry.key}` : l.entries.map((e) => e.id).join('')))

describe('cards by lines', () => {
  it('fit as many cards to a line as the width holds, as the grid does', () => {
    expect(cardColumns(100)).toBe(1)
    expect(cardColumns(220)).toBe(1)
    expect(cardColumns(451)).toBe(1)
    expect(cardColumns(452)).toBe(2)
    expect(cardColumns(700)).toBe(3)
  })

  it('break a list into lines, a group head on its own line and its cards on a new one', () => {
    const entries = [row('a'), row('b'), row('c'), group('x'), row('d'), row('e'), row('f'), row('g')]
    expect(shape(cardLines(entries, 2))).toEqual(['ab', 'c', '#x', 'de', 'fg'])
    expect(shape(cardLines(entries, 3))).toEqual(['abc', '#x', 'def', 'g'])
    expect(cardLines<Entry>([], 3)).toEqual([])
  })
})

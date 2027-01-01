import type { BlockWithPlacement, ViewGroup } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { entryRowKeys, shownAbove, viewEntries } from './view-rows.js'

const group = (key: string): ViewGroup => ({ key, label: key, nodeId: null })
const row = (id: string, rank?: number, g: ViewGroup | null = null): BlockWithPlacement => ({
  block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0 },
  placement: { id: `p-${id}`, blockId: id, parentId: 'home', position: `a${id}`, createdAt: 0, isReference: false },
  placementCount: 1,
  referenceCount: 1,
  ...(rank === undefined ? {} : { view: { rank, group: g, sorted: true } }),
})

describe('the row shown above another', () => {
  it('is the one before it in a list in your order, past the rows skipped', () => {
    const [first, second, third] = [row('1'), row('2'), row('3')]
    const list = [first, second, third]
    expect(shownAbove(list, third, new Set())?.block.id).toBe('2')
    expect(shownAbove(list, third, new Set(['p-2']))?.block.id).toBe('1')
    expect(shownAbove(list, first, new Set())).toBeUndefined()
  })

  it("is the view's, in the row's own group", () => {
    const a = row('1', 2, group('x'))
    const b = row('2', 0, group('y'))
    const c = row('3', 1, group('x'))
    expect(shownAbove([a, b, c], a, new Set())?.block.id).toBe('3')
    expect(shownAbove([a, b, c], c, new Set())).toBeUndefined()
  })
})

describe('the private nodes a shared list keeps a place for', () => {
  const place = (id: string, position: string) => ({ id, position })
  /** Each entry by what it draws: a row's or a private node's id, a group's key, a count. */
  const drawn = (entries: ReturnType<typeof viewEntries>) =>
    entries.map((e) => (e.kind === 'row' ? e.item.block.id : e.kind === 'group' ? `#${e.group.key}` : e.kind === 'private' ? `(${e.id})` : `+${e.count}`))

  it('stand among the rows by their positions, after a row at the same one', () => {
    const list = [row('1'), row('3'), row('5')]
    const privates = [place('last', 'a6'), place('tie', 'a3'), place('first', 'a0'), place('mid', 'a2')]
    expect(drawn(viewEntries(list, privates))).toEqual(['(first)', '1', '(mid)', '3', '(tie)', '5', '(last)'])
    expect(drawn(viewEntries([], privates))).toEqual(['(first)', '(mid)', '(tie)', '(last)'])
  })

  it('follow the last row shown where a view orders the list', () => {
    const list = [row('1', 2, group('x')), row('2', 0, group('y')), row('3', 1, group('x'))]
    expect(drawn(viewEntries(list, [place('b', 'a2'), place('a', 'a0')]))).toEqual(['#y', '2', '#x', '3', '1', '(a)', '(b)'])
  })

  it('show the first fifty of a run, and count the rest', () => {
    const run = (n: number) => Array.from({ length: n }, (_, i) => place(`n${i}`, `a1${String(i).padStart(4, '0')}`))
    const shown = drawn(viewEntries([row('1'), row('2')], [...run(1290), place('apart', 'a3')]))
    expect(shown).toHaveLength(1 + 50 + 1 + 1 + 1)
    expect(shown.slice(50)).toEqual(['(n49)', '+1240', '2', '(apart)'])
    expect(drawn(viewEntries([row('1')], run(50)))).toHaveLength(51)
  })

  it('are no rows of the model, which the caret, a selection and a drag move through', () => {
    expect(entryRowKeys(viewEntries([row('1'), row('2')], [place('mid', 'a1V')]), 'home')).toEqual(['p-1', 'p-2'])
  })
})

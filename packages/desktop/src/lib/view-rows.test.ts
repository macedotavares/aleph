import type { BlockWithPlacement, ViewGroup } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { shownAbove } from './view-rows.js'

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

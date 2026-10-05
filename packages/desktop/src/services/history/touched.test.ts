import { describe, expect, it } from 'vitest'
import { touchedBy } from './touched.js'

describe('touchedBy', () => {
  it('a text change marks its block', () => {
    expect(touchedBy([{ kind: 'updateBlock', blockId: 'b', before: 'x', after: 'y', beforeKind: null, afterKind: null }]))
      .toEqual({ blocks: ['b'], placements: [] })
  })

  it('a move marks the moved row alone', () => {
    expect(touchedBy([{ kind: 'movePlacement', placementId: 'p', oldParentId: 'a', oldPos: 'a0', newParentId: 'b', newPos: 'a0' }]))
      .toEqual({ blocks: [], placements: ['p'] })
  })

  it("a placement marks its row, and its block, since one put back has a new id", () => {
    expect(touchedBy([{ kind: 'removePlacement', placementId: 'p', blockId: 'b', parentId: 'a', position: 'a0' }]))
      .toEqual({ blocks: ['b'], placements: ['p'] })
  })

  it("a tag's settings mark the tag, and none of its carriers", () => {
    expect(touchedBy([{ kind: 'setTagColor', tagId: 't', before: 'blue', after: 'red' }]))
      .toEqual({ blocks: ['t'], placements: [] })
  })

  it('a value marks the row that holds the field', () => {
    expect(touchedBy([{ kind: 'addPropertyValue', valueId: 'v', field: { id: 'f', blockId: 'owner', propertyId: 'p' }, value: 'x', refBlockId: null }]))
      .toEqual({ blocks: ['owner'], placements: [] })
  })

  it('a step of several commands marks each once', () => {
    const touched = touchedBy([
      { kind: 'createBlock', blockId: 'n' },
      { kind: 'updateBlock', blockId: 'a', before: 'ab', after: 'a', beforeKind: null, afterKind: null },
      { kind: 'updateBlock', blockId: 'a', before: 'a', after: 'ax', beforeKind: null, afterKind: null },
    ])
    expect(touched.blocks.sort()).toEqual(['a', 'n'])
  })

  it('reordering values points at no row', () => {
    expect(touchedBy([{ kind: 'reorderPropertyValues', propertyId: 'p', before: [], after: [] }]))
      .toEqual({ blocks: [], placements: [] })
  })
})

import type { BlockWithPlacement, ChildPlace } from '@aleph/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const service = vi.hoisted(() => ({ createBlock: vi.fn(), childPlaces: vi.fn() }))
vi.mock('../services/local-data-service.js', () => ({ localDataService: service }))

import { createRowAt, keysAt, placeOfDrop } from './new-row.js'

const places: ChildPlace[] = ['a0', 'a1', 'a2'].map((position, i) => ({ placementId: `p${i}`, blockId: `b${i}`, position }))
const row = (id: string, view?: BlockWithPlacement['view']): BlockWithPlacement => ({
  block: { id, content: id, type: null, kind: null, createdAt: 0, updatedAt: 0 },
  placement: { id: `p-${id}`, blockId: id, parentId: 'home', position: 'a3', createdAt: 0, isReference: false },
  placementCount: 1,
  referenceCount: 1,
  ...(view === undefined ? {} : { view }),
})

beforeEach(() => {
  vi.clearAllMocks()
  service.childPlaces.mockResolvedValue(places)
  service.createBlock.mockResolvedValue(row('new'))
})

describe('a row made beside another', () => {
  it('names that row, for the main process to work the key out', async () => {
    await createRowAt('home', { after: row('a').placement }, 'text', 'pasted')
    expect(service.createBlock).toHaveBeenCalledWith('text', null, 'home', expect.any(String), { after: 'a3', origin: 'pasted' })
    await createRowAt('home', { before: row('a').placement })
    expect(service.createBlock).toHaveBeenLastCalledWith('', null, 'home', expect.any(String), { before: 'a3' })
    await createRowAt('home', { end: 'last' })
    expect(service.createBlock).toHaveBeenLastCalledWith('', null, 'home', expect.any(String), { end: 'last' })
  })
})

describe('the keys of rows moved in', () => {
  it.each([
    [{ after: 'p0' }, 'a0', 'a1'],
    [{ before: 'p0' }, '', 'a0'],
    [{ after: 'p2' }, 'a2', '~'],
    [{ end: 'first' }, '', 'a0'],
    [{ end: 'last' }, 'a2', '~'],
    [{ before: 'gone' }, 'a2', '~'],
  ] as const)('%j stand between its neighbours among every row the parent holds, in order', async (place, low, high) => {
    const keys = await keysAt('home', place, 2)
    expect(keys).toHaveLength(2)
    expect([low, ...keys, high]).toEqual([low, ...keys, high].sort((a, b) => (a < b ? -1 : 1)))
  })
})

describe('where a drop goes in the file', () => {
  const at = { insertBeforePlacementId: 'p-below', insertAfterPlacementId: 'p-above' }
  const sorted = [row('a', { rank: 0, group: null, sorted: true })]

  it('is before the row below in a list in your order, and after the row above in one a view orders', () => {
    expect(placeOfDrop(at, [row('a')], [])).toEqual({ before: 'p-below' })
    expect(placeOfDrop(at, sorted, [])).toEqual({ after: 'p-above' })
  })

  it('is never beside a row being dragged, and is last with no row below', () => {
    expect(placeOfDrop(at, sorted, ['p-above'])).toEqual({ before: 'p-below' })
    expect(placeOfDrop({ insertBeforePlacementId: null }, sorted, [])).toEqual({ end: 'last' })
  })
})

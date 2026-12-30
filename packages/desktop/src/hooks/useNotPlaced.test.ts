// Whether the line under a shared node's title says the outline holds it nowhere (docs/plans/network-1-people.md,
// 1b.2). The flag is the one the Shared node's rows carry, which `shared-placed.test.ts` holds. Every name is invented.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { useNotPlaced } from './useNotPlaced.js'

const mocks = vi.hoisted(() => ({ shared: vi.fn(), useChildren: vi.fn() }))
vi.mock('./useNetwork.js', () => ({ useSharedWithYou: mocks.shared }))
vi.mock('./useChildren.js', () => ({ useChildren: mocks.useChildren }))

const TRIP = 'trip-plan'
const FERRY = 'ferry-times'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.shared.mockReturnValue({ node: TRIP })
  mocks.useChildren.mockReturnValue({ items: [{ block: { id: FERRY }, notPlaced: true }, { block: { id: TRIP } }] })
})

const notPlaced = (node: string): boolean => renderHook(() => useNotPlaced(node)).result.current

describe('a node someone shares with you', () => {
  it('is not placed when its row under the Shared node says so', () => {
    mocks.useChildren.mockReturnValue({ items: [{ block: { id: TRIP }, notPlaced: true }] })
    expect(notPlaced(TRIP)).toBe(true)
    expect(mocks.useChildren).toHaveBeenCalledWith(SHARED_BLOCK_ID, true, { whole: true })
  })

  it('is placed when its own row carries no flag, whatever another’s carries', () => {
    expect(notPlaced(TRIP)).toBe(false)
  })

  it('reads no list on any other page', () => {
    mocks.shared.mockReturnValue(null)
    mocks.useChildren.mockReturnValue({ items: [] })
    expect(notPlaced(TRIP)).toBe(false)
    expect(mocks.useChildren).toHaveBeenCalledWith(SHARED_BLOCK_ID, false, { whole: true })
  })
})

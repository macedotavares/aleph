// Move to… on a node's row, and on a selection of them. A row at a shared node's home, under the Shared node, as
// Network lists it, is never moved: Move to… makes one more place for its node (docs/plans/network-1-people.md, 1b.2).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { HOME_BLOCK_ID, LAST_POSITION, type Placement } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { currentToast, dismissToast } from '../lib/toast.js'
import { useMoveTo, usePlaceSelection } from './useMoveTo.js'

const mocks = vi.hoisted(() => ({
  bump: vi.fn(),
  jumpToBlock: vi.fn(),
  recordMovePlacement: vi.fn(),
  batch: vi.fn((_label: string, run: () => unknown) => Promise.resolve(run())),
  getChildUnder: vi.fn(),
  createPlacement: vi.fn(),
  getBlock: vi.fn(),
  getChildren: vi.fn(),
}))
vi.mock('../contexts/DataVersion.js', () => ({ useDataVersion: () => ({ bump: mocks.bump }) }))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: mocks.jumpToBlock }) }))
vi.mock('../lib/new-row.js', () => ({ keyAt: () => Promise.resolve('a1') }))
vi.mock('../services/history/index.js', () => ({ recordMovePlacement: mocks.recordMovePlacement, historyStore: { batch: mocks.batch } }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getChildUnder: mocks.getChildUnder, createPlacement: mocks.createPlacement, getBlock: mocks.getBlock, getChildren: mocks.getChildren },
}))

const TRIP = 'trip-plan'
const FERRY = 'ferry-times'
const RECIPES = 'recipes-to-try'

const placeUnder = (parentId: string, blockId = TRIP): Placement => ({ id: `place-${blockId}`, blockId, parentId, position: 'a0', createdAt: 0 })

const moveTo = async (placement: Placement, destination: string): Promise<void> => {
  const { result } = renderHook(() => useMoveTo())
  await act(() => result.current(placement, destination))
}

/** A page of `id` in the window, laid out or not: jsdom lays nothing out, so its boxes are stood in. */
function page(id: string, laidOut: boolean): HTMLElement {
  const el = document.createElement('div')
  el.dataset.pageId = id
  const boxes = laidOut ? [new DOMRect(0, 0, 10, 10)] : []
  el.getClientRects = () => Object.assign(boxes, { item: (i: number) => boxes[i] ?? null })
  document.body.append(el)
  return el
}

beforeEach(() => {
  mocks.getChildUnder.mockResolvedValue(null)
  mocks.createPlacement.mockResolvedValue({ id: 'made' })
  mocks.getBlock.mockResolvedValue({ content: 'Recipes to try' })
  mocks.getChildren.mockResolvedValue([])
})

/** Recipes to try as a row under the trip plan, so that placing the plan there would put it inside itself. */
const recipesInsideTrip = (): void => {
  mocks.getChildren.mockImplementation((id: string) => Promise.resolve(id === TRIP ? [{ block: { id: RECIPES } }] : []))
}
afterEach(() => {
  vi.clearAllMocks()
  document.body.replaceChildren()
  const toast = currentToast()
  if (toast !== null) dismissToast(toast.id)
})

describe('Move to…', () => {
  it('of a row at the Shared node’s home places the node at the destination’s end, moves nothing, and says Placed in Recipes to try', async () => {
    await moveTo(placeUnder(SHARED_BLOCK_ID), RECIPES)
    expect(mocks.recordMovePlacement).not.toHaveBeenCalled()
    expect(mocks.createPlacement).toHaveBeenCalledWith(TRIP, RECIPES, LAST_POSITION)
    expect(mocks.bump).toHaveBeenCalled()
    expect(currentToast()?.text).toBe('Placed in Recipes to try')
    currentToast()
      ?.actions.find((action) => action.label === 'Show')
      ?.run()
    expect(mocks.jumpToBlock).toHaveBeenCalledWith(RECIPES, 'link')
  })

  it('says nothing when the destination’s page is on screen', async () => {
    page(RECIPES, true)
    await moveTo(placeUnder(SHARED_BLOCK_ID), RECIPES)
    expect(mocks.createPlacement).toHaveBeenCalled()
    expect(currentToast()).toBeNull()
  })

  it('says where the node went when the destination’s page is in the window and out of sight', async () => {
    page(RECIPES, false)
    // A tab behind in the side pane: laid out, and hidden.
    page(RECIPES, true).style.visibility = 'hidden'
    await moveTo(placeUnder(SHARED_BLOCK_ID), RECIPES)
    expect(currentToast()?.text).toBe('Placed in Recipes to try')
  })

  it('writes nothing when the destination holds the node, and tells the person it has it already', async () => {
    mocks.getChildUnder.mockResolvedValue({ block: { id: TRIP } })
    await moveTo(placeUnder(SHARED_BLOCK_ID), RECIPES)
    expect(mocks.createPlacement).not.toHaveBeenCalled()
    expect(mocks.recordMovePlacement).not.toHaveBeenCalled()
    expect(currentToast()?.text).toBe('Recipes to try already has that node.')
  })

  it('says why a place was refused, and rejects so that nothing follows the node there', async () => {
    mocks.createPlacement.mockRejectedValue(new Error('A node can’t go inside itself.'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useMoveTo())
    await expect(result.current(placeUnder(SHARED_BLOCK_ID), RECIPES)).rejects.toThrow('inside itself')
    expect(currentToast()).toMatchObject({ text: 'A node can’t go inside itself.', failed: true })
    logged.mockRestore()
  })

  it('asks first whether the destination is inside the node, and says so in the window’s words with nothing placed', async () => {
    recipesInsideTrip()
    const { result } = renderHook(() => useMoveTo())
    await expect(result.current(placeUnder(SHARED_BLOCK_ID), RECIPES)).rejects.toThrow('A node can’t go inside itself.')
    expect(mocks.createPlacement).not.toHaveBeenCalled()
    expect(currentToast()).toMatchObject({ text: 'A node can’t go inside itself.', failed: true })
  })

  it('of any other row moves it, and places nothing', async () => {
    await moveTo(placeUnder(HOME_BLOCK_ID), RECIPES)
    expect(mocks.recordMovePlacement).toHaveBeenCalledWith(`place-${TRIP}`, HOME_BLOCK_ID, 'a0', RECIPES, 'a1')
    expect(mocks.createPlacement).not.toHaveBeenCalled()
  })
})

describe('Move to… on a selection', () => {
  const rows = (...parents: string[]) => parents.map((parentBlockId, i) => ({ blockId: [TRIP, FERRY][i] ?? null, parentBlockId }))
  const placeSelection = async (selected: ReturnType<typeof rows>): Promise<boolean> => {
    const { result } = renderHook(() => usePlaceSelection())
    let taken = false
    await act(async () => {
      taken = await result.current(selected, RECIPES)
    })
    return taken
  }

  it('of rows at the Shared node’s home places each node in one undo step, and one toast counts them', async () => {
    expect(await placeSelection(rows(SHARED_BLOCK_ID, SHARED_BLOCK_ID))).toBe(true)
    expect(mocks.batch.mock.calls.map(([label]) => label)).toEqual(['drop-clones'])
    expect(mocks.createPlacement.mock.calls).toEqual([
      [TRIP, RECIPES, LAST_POSITION],
      [FERRY, RECIPES, LAST_POSITION],
    ])
    expect(currentToast()?.text).toBe('Placed 2 nodes in Recipes to try')
  })

  it('places the rest when one is refused, and says why that one was', async () => {
    mocks.createPlacement.mockRejectedValueOnce(new Error('A node can’t go inside itself.'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await placeSelection(rows(SHARED_BLOCK_ID, SHARED_BLOCK_ID))).toBe(true)
    expect(mocks.createPlacement).toHaveBeenCalledTimes(2)
    expect(currentToast()).toMatchObject({ text: 'A node can’t go inside itself.', failed: true })
    logged.mockRestore()
  })

  it('places the nodes the destination is outside, and says why the one it is inside stays put', async () => {
    recipesInsideTrip()
    expect(await placeSelection(rows(SHARED_BLOCK_ID, SHARED_BLOCK_ID))).toBe(true)
    expect(mocks.createPlacement.mock.calls).toEqual([[FERRY, RECIPES, LAST_POSITION]])
    expect(currentToast()).toMatchObject({ text: 'A node can’t go inside itself.', failed: true })
  })

  it('that holds a node’s home row places that node alone, and leaves the other rows where they are', async () => {
    expect(await placeSelection(rows(SHARED_BLOCK_ID, HOME_BLOCK_ID))).toBe(true)
    expect(mocks.createPlacement.mock.calls).toEqual([[TRIP, RECIPES, LAST_POSITION]])
    expect(mocks.recordMovePlacement).not.toHaveBeenCalled()
    expect(currentToast()?.text).toBe('Placed in Recipes to try')
  })

  it('leaves a selection holding no home row to be moved as it was', async () => {
    expect(await placeSelection(rows(HOME_BLOCK_ID, HOME_BLOCK_ID))).toBe(false)
    expect(mocks.createPlacement).not.toHaveBeenCalled()
  })
})

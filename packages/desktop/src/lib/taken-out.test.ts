// The toast after a node someone shared leaves its last place in the outline (docs/plans/network-1-people.md,
// 1b.2): its words, and Show, which opens Network. Every name is invented.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useTakenOutToast } from '../hooks/useTakenOutToast.js'
import { announceTakenOut } from './taken-out.js'
import { currentToast, dismissToast } from './toast.js'

const mocks = vi.hoisted(() => ({ navigateToSection: vi.fn(), getBlock: vi.fn() }))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ navigateToSection: mocks.navigateToSection }) }))
vi.mock('../services/local-data-service.js', () => ({ localDataService: { getBlock: mocks.getBlock } }))

const TRIP = 'trip-plan'

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  const toast = currentToast()
  if (toast !== null) dismissToast(toast.id)
})

/** A delete says it took `TRIP`, holding `content`, out of its last place. */
async function takeOut(content: string): Promise<void> {
  mocks.getBlock.mockResolvedValue({ id: TRIP, content })
  renderHook(() => {
    useTakenOutToast()
  })
  await act(async () => {
    announceTakenOut(TRIP)
    await Promise.resolve()
  })
}

describe('a node taken out of its last place', () => {
  it('is said to stay in Network, and Show opens Network', async () => {
    await takeOut('Trip plan')
    expect(mocks.getBlock).toHaveBeenCalledWith(TRIP)
    expect(currentToast()?.text).toBe('Took Trip plan out of your outline. It stays in Network.')
    currentToast()
      ?.actions.find((action) => action.label === 'Show')
      ?.run()
    expect(mocks.navigateToSection).toHaveBeenCalledWith('network')
  })

  it('is called this node when it has no name', async () => {
    await takeOut('')
    expect(currentToast()?.text).toBe('Took this node out of your outline. It stays in Network.')
  })
})

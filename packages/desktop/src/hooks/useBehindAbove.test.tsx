// The node above a page whose readers are behind (`useBehindAbove`), from the
// page's own ancestors, which are read only while some node is behind.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { refreshPublished } from '../services/published-data-service.js'
import { useBehindAbove } from './useBehindAbove.js'

const ancestors = vi.hoisted(() => vi.fn((_: string) => Promise.resolve(['outer', 'inner'])))
vi.mock('../services/local-data-service.js', () => ({ localDataService: { getBlockAncestors: ancestors } }))

async function behind(changed: string[]): Promise<void> {
  const view = { on: true, defaultInstance: 'aleph.example', accounts: [], name: null, changed, left: 0, progress: null }
  vi.stubGlobal('aleph', { publishedState: () => Promise.resolve(view), onPublishedChanged: () => () => {}, onSharingChanged: () => () => {} })
  await act(() => refreshPublished())
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  ancestors.mockClear()
})

describe('useBehindAbove', () => {
  it('asks nothing while every reader has the latest', async () => {
    await behind([])
    const { result } = renderHook(() => useBehindAbove('page'))
    expect(result.current).toBeNull()
    expect(ancestors).not.toHaveBeenCalled()
  })

  it('names the nearest node above, never the page itself, and nothing once it is released', async () => {
    await behind(['page', 'outer', 'inner'])
    const { result } = renderHook(() => useBehindAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toBe('inner')
    await behind(['page'])
    expect(result.current).toBeNull()
  })
})

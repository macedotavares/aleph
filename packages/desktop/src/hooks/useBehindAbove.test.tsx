// The node above a page whose readers are behind (`useBehindAbove`), from the
// page's own ancestors, which are read only while some node is behind.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { refreshPublished } from '../services/published-data-service.js'
import { useBehindAbove } from './useBehindAbove.js'

const ancestors = vi.hoisted(() => vi.fn((_: string) => Promise.resolve(['outer', 'inner', 'under'])))
/** The instance the page itself is public on. */
const own = vi.hoisted(() => ({ published: undefined as string | undefined }))
vi.mock('./useBlock.js', () => ({ useBlock: (id: string) => ({ block: { id, content: '', kind: null, published: own.published } }) }))
vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlockAncestors: ancestors,
    getBlock: (id: string) => Promise.resolve({ id, content: '', kind: null, published: id === 'under' ? undefined : 'aleph.example' }),
  },
}))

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

  it('leaves a page everyone can view to speak for itself', async () => {
    own.published = 'aleph.example'
    await behind(['outer'])
    const { result } = renderHook(() => useBehindAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toBeNull()
    own.published = undefined
  })

  it('names the nearest public node above, and nothing once that one is released, whatever the one around it waits for', async () => {
    await behind(['outer', 'inner'])
    const { result } = renderHook(() => useBehindAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toEqual({ blockId: 'inner', domain: 'aleph.example' })
    await behind(['outer'])
    expect(result.current).toBeNull()
  })
})

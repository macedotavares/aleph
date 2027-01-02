// The node above a page whose mark ends its path (`useOpenAbove`), from the page's own ancestors, which are read only
// while some node's readers are behind or its link is open.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { SharedNodeDetails } from '@aleph/shared'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { refreshPublished } from '../services/published-data-service.js'
import { useOpenAbove } from './useOpenAbove.js'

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

describe('useOpenAbove', () => {
  it('asks nothing while every reader has the latest', async () => {
    await behind([])
    const { result } = renderHook(() => useOpenAbove('page'))
    expect(result.current).toBeNull()
    expect(ancestors).not.toHaveBeenCalled()
  })

  it('leaves a page everyone can view to speak for itself', async () => {
    own.published = 'aleph.example'
    await behind(['outer'])
    const { result } = renderHook(() => useOpenAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toBeNull()
    own.published = undefined
  })

  it('names the nearest public node above, and nothing once that one is released, whatever the one around it waits for', async () => {
    await behind(['outer', 'inner'])
    const { result } = renderHook(() => useOpenAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toEqual({ blockId: 'inner', domain: 'aleph.example' })
    await behind(['outer'])
    expect(result.current).toBeNull()
  })

  /** The shared nodes as the main process sends them. */
  const shared = async (...nodes: Array<Partial<SharedNodeDetails>>): Promise<void> => {
    const details = nodes.map((over) => ({ node: 'under', owner: 'ana', you: 'ana', role: 'edit', ...over }) as SharedNodeDetails)
    await act(() => {
      windowSharedNodes().take({ nodes: details, joins: [], requests: [], people: [], ended: [] })
      return Promise.resolve()
    })
  }

  it('names a node above that its link opens, for as long as it does', async () => {
    await behind([])
    await shared({ link: 'link-edit' })
    const { result } = renderHook(() => useOpenAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toEqual({ blockId: 'under' })
    await shared({})
    expect(result.current).toBeNull()
  })

  it('leaves a page its own link opens, and one someone else shares, to speak for themselves', async () => {
    await behind([])
    await shared({ node: 'page', link: 'link-view' }, { owner: 'bea', link: 'link-view' })
    const { result } = renderHook(() => useOpenAbove('page'))
    await act(() => Promise.resolve())
    expect(result.current).toBeNull()
    await shared()
  })
})

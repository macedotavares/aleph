// A search node's query, when its read fails (backlog #1369): the failure is
// logged with the node it was reading, the hook stops counting as loading,
// and it keeps the query it showed for that node, never another node's.

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { SearchQuery } from '@aleph/shared'
import { DataVersionProvider, useDataVersion } from '../contexts/DataVersion.js'
import { useSearchQuery } from './useSearchQuery.js'

const { getQuery } = vi.hoisted(() => ({ getQuery: vi.fn<(blockId: string) => Promise<SearchQuery | null>>() }))

vi.mock('../services/local-data-service.js', () => ({
  localDataService: { getSearchQuery: getQuery },
}))

const wrapper = ({ children }: { children: ReactNode }) => <DataVersionProvider>{children}</DataVersionProvider>
const ONE: SearchQuery = { filter: null, limit: 50 }

function renderQuery(blockId: string) {
  return renderHook((props: { blockId: string }) => ({ q: useSearchQuery(props.blockId), bump: useDataVersion().bump }), { wrapper, initialProps: { blockId } })
}

let logged: MockInstance
beforeEach(() => {
  getQuery.mockReset()
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  logged.mockRestore()
})

describe('useSearchQuery, when its read fails', () => {
  it('logs the node it was reading and stops loading', async () => {
    getQuery.mockRejectedValue(new Error('no answer'))
    const { result } = renderQuery('search-1')
    await waitFor(() => {
      expect(result.current.q.loading).toBe(false)
    })
    expect(result.current.q.query).toBeNull()
    expect(logged).toHaveBeenCalledWith('[search] reading the query of search-1 failed', expect.any(Error))
  })

  it('keeps the query it showed for the same node', async () => {
    getQuery.mockResolvedValueOnce(ONE)
    const { result } = renderQuery('search-1')
    await waitFor(() => {
      expect(result.current.q.query).toEqual(ONE)
    })
    getQuery.mockRejectedValueOnce(new Error('no answer'))
    act(() => {
      result.current.bump(['search:search-1'])
    })
    await waitFor(() => {
      expect(logged).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(result.current.q.loading).toBe(false)
    })
    expect(result.current.q.query).toEqual(ONE)
  })

  it('shows no query rather than the node before', async () => {
    getQuery.mockResolvedValueOnce(ONE)
    const { result, rerender } = renderQuery('search-1')
    await waitFor(() => {
      expect(result.current.q.query).toEqual(ONE)
    })
    getQuery.mockRejectedValueOnce(new Error('no answer'))
    rerender({ blockId: 'search-2' })
    await waitFor(() => {
      expect(logged).toHaveBeenCalledWith('[search] reading the query of search-2 failed', expect.any(Error))
    })
    await waitFor(() => {
      expect(result.current.q.loading).toBe(false)
    })
    expect(result.current.q.query).toBeNull()
  })
})

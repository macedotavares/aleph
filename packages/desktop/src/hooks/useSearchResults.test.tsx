// When a search node runs its query again (docs/plans/live-search-results.md).
//
// An open one runs after every write. A collapsed one shows nothing, so it
// waits for the writes to pause: typing on a page full of collapsed search
// nodes runs none of them. Opening one runs it at once.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { SearchQuery } from '@aleph/shared'
import { DataVersionProvider, useDataVersion } from '../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC, GRAPH_SETTLED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { useSearchResults } from './useSearchResults.js'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    executeSearchQuery: vi.fn(async () => []),
    getBlockRow: vi.fn(async () => null),
  },
}))

const execute = vi.mocked(localDataService.executeSearchQuery)
const QUERY: SearchQuery = { filter: { kind: 'all', children: [{ kind: 'task', state: 'todo' }] } }

const wrapper = ({ children }: { children: ReactNode }) => <DataVersionProvider>{children}</DataVersionProvider>

function renderSearch(collapsed: boolean, query: SearchQuery | null = QUERY) {
  return renderHook(
    (props: { collapsed: boolean }) => ({
      results: useSearchResults('search-1', query, { collapsed: props.collapsed }),
      bump: useDataVersion().bump,
    }),
    { wrapper, initialProps: { collapsed } },
  )
}

beforeEach(() => {
  execute.mockClear()
})

describe('useSearchResults', () => {
  it('runs an open search node after every write', async () => {
    const { result } = renderSearch(false)
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    act(() => result.current.bump([GRAPH_CHANGED_TOPIC]))
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
  })

  it('runs a collapsed one only once the writes pause', async () => {
    const { result } = renderSearch(true)
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    act(() => result.current.bump([GRAPH_CHANGED_TOPIC]))
    act(() => result.current.bump([GRAPH_CHANGED_TOPIC]))
    await new Promise((r) => setTimeout(r, 20))
    expect(execute).toHaveBeenCalledTimes(1)
    act(() => result.current.bump([GRAPH_SETTLED_TOPIC]))
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
  })

  it('runs a collapsed one at once when it opens', async () => {
    const { rerender } = renderSearch(true)
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    rerender({ collapsed: false })
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
  })

  it('never runs for a row that is not a search node', async () => {
    const { result } = renderSearch(false, null)
    act(() => result.current.bump([GRAPH_CHANGED_TOPIC]))
    act(() => result.current.bump([GRAPH_SETTLED_TOPIC]))
    await new Promise((r) => setTimeout(r, 20))
    expect(execute).not.toHaveBeenCalled()
  })
})

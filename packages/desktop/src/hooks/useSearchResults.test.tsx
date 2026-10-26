// When a search node reads its results again (docs/plans/live-search-results.md,
// docs/plans/ea8-search-kept-current.md).
//
// The main process keeps them as the writes come, and names the node in the
// change set that changed them: the node reads again then (`search:<id>`),
// open or collapsed, and for no other write. A node on screen twice shares
// one read (TASKS.md, Search, your answer of 2026-10-13). Reads are shared
// across the module, so each test names a node of its own.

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

function renderSearch(id: string, query: SearchQuery | null = QUERY) {
  return renderHook(
    () => ({
      results: useSearchResults(id, query),
      bump: useDataVersion().bump,
    }),
    { wrapper },
  )
}

beforeEach(() => {
  execute.mockClear()
})

describe('useSearchResults', () => {
  it('reads again where a change set names the node', async () => {
    const { result } = renderSearch('named')
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    act(() => result.current.bump(['search:named']))
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
  })

  it('reads nothing for a write that names another node, or none', async () => {
    const { result } = renderSearch('unnamed')
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    act(() => result.current.bump([GRAPH_CHANGED_TOPIC, 'search:another']))
    act(() => result.current.bump([GRAPH_SETTLED_TOPIC]))
    await new Promise((r) => setTimeout(r, 20))
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('reads a node on screen twice once per naming', async () => {
    const { result } = renderHook(
      () => ({
        pin: useSearchResults('twice', QUERY),
        row: useSearchResults('twice', QUERY),
        bump: useDataVersion().bump,
      }),
      { wrapper },
    )
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(1))
    act(() => result.current.bump(['search:twice']))
    await waitFor(() => expect(execute).toHaveBeenCalledTimes(2))
    await new Promise((r) => setTimeout(r, 20))
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('never reads for a row that is not a search node', async () => {
    const { result } = renderSearch('plain', null)
    act(() => result.current.bump(['search:plain', GRAPH_CHANGED_TOPIC]))
    await new Promise((r) => setTimeout(r, 20))
    expect(execute).not.toHaveBeenCalled()
  })
})

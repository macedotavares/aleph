// The two calls the hooks of the children lists make on the data service, as
// mocks, and a store's list read as rows (the tests of DataVersion and
// useChildren; RA10 of the test audit). A test hands the mock to its module with
//
//   vi.mock('../services/local-data-service.js', async () => (await import('../../test-support/children-service-mock.js')).childrenServiceMock())

import type { BlockWithPlacement } from '@aleph/shared'
import { vi, type Mock } from 'vitest'

export function childrenServiceMock(): { localDataService: { getChildren: Mock; getChildrenOf: Mock } } {
  return {
    localDataService: {
      getChildren: vi.fn(),
      getChildrenOf: vi.fn(),
    },
  }
}

/** The ids a store holds under `key` (null is the top), each made a row by `row`. */
export function listIn(store: Record<string, string[]>, key: string | null, row: (id: string) => BlockWithPlacement): BlockWithPlacement[] {
  return (store[key ?? 'null'] ?? []).map(row)
}

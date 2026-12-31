// The continuous calendar's read ahead (`useDayPreload`, VZ2) reads each list as
// its mount reads it (backlog #1828, docs/plans/list-filter-chain.md, D6): a
// month's days with no place, a day at its own, and each row under the day at
// the place its mount gives it (`pathUnder`), so a day or a row with its own
// filter mounts on the rows the filter keeps.

import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { LIST_FIRST_WINDOW, type CalendarDay, type ChildrenWindowRead } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { mockedMethod } from '../../test-support/mocked-method.js'
import { blockRow } from '../../test-support/block-rows.js'
import { useDayPreload } from './useDayPreload.js'

vi.mock('../services/local-data-service.js', () => ({ localDataService: { readChildrenWindows: vi.fn(), getChildrenOf: vi.fn(), getChildren: vi.fn() } }))
vi.mock('./useBlock.js', () => ({ preloadBlock: vi.fn(async () => {}) }))
vi.mock('./useBlockProperties.js', () => ({ preloadBlockProperties: vi.fn(async () => []) }))
vi.mock('./useBlockReferences.js', () => ({ preloadBlockReferences: vi.fn(async () => {}) }))

const readChildrenWindows = mockedMethod(localDataService, 'readChildrenWindows')
const getChildrenOf = mockedMethod(localDataService, 'getChildrenOf')

/** An invented day in its month, with a row under it that holds a row of its own. */
const STORE: Record<string, string[]> = { month: ['day'], day: ['plans'], plans: ['detail'] }
const DAY: CalendarDay = { blockId: 'day', placementId: 'p-day', iso: '2026-03-18', monthId: 'month', yearId: 'year' }

describe("the continuous calendar's read ahead", () => {
  it('reads the month with no place, the day at its own, and each row under it at the place its mount gives it', async () => {
    const reads: ChildrenWindowRead[] = []
    readChildrenWindows.mockImplementation(async (asked: ChildrenWindowRead[]) => {
      reads.push(...asked)
      return asked.map((read) => {
        const rows = (STORE[read.parentId ?? 'null'] ?? []).map((id) => blockRow(id, { parentId: read.parentId }))
        return { length: rows.length, start: 0, rows }
      })
    })
    let preload: ReturnType<typeof useDayPreload> = () => {}
    function Probe() {
      preload = useDayPreload()
      return null
    }
    render(
      <DataVersionProvider>
        <Probe />
      </DataVersionProvider>,
    )
    preload([DAY], [])
    await waitFor(() => {
      expect(reads.map((read) => read.parentId)).toEqual(['month', 'day', 'plans', 'detail'])
    })
    const first = { at: { index: 0 }, count: LIST_FIRST_WINDOW }
    expect(reads).toEqual([
      { parentId: 'month', ...first },
      { parentId: 'day', ...first, within: [['day']] },
      { parentId: 'plans', ...first, within: [['day', 'plans']] },
      { parentId: 'detail', ...first, within: [['day', 'plans', 'detail']] },
    ])
    // The field definitions alone are read whole, and only where a row holds a field.
    expect(getChildrenOf).not.toHaveBeenCalled()
  })
})

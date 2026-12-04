// The Calendar's days arrive by their own global alone (E110,
// docs/plans/calendar-days-list.md): a note on a day, or a row that links to
// the day and nothing else, names the day in `blocks` or `places` and reads no
// list of days, in either hook that holds one.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import type { CalendarDay, ChangeSet } from '@aleph/shared'
import { dayBlockId, monthBlockId, yearBlockId } from '@aleph/shared'
import { DataVersionProvider } from '../contexts/DataVersion.js'
import { bridgeHear, resetHeard } from '../services/data-version-bridge.js'
import { REFRESH_MS, useCalendarDays } from './useCalendarDays.js'
import { useDayYearCss } from './useDayYearCss.js'

const { listCalendarDays, getChildren, getChildrenOf } = vi.hoisted(() => ({
  listCalendarDays: vi.fn<() => Promise<CalendarDay[]>>(),
  getChildren: vi.fn(),
  getChildrenOf: vi.fn(),
}))

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    listCalendarDays,
    getChildren,
    getChildrenOf,
  },
}))

const DAY = dayBlockId(2026, 3, 14)

function day(yearId: string): CalendarDay {
  return { blockId: DAY, placementId: 'place-day', iso: '2026-03-14', monthId: monthBlockId(2026, 3), yearId }
}

function changeSet(seq: number, names: Partial<Omit<ChangeSet, 'seq'>> = {}): ChangeSet {
  return {
    seq,
    from: [],
    blocks: [],
    lists: [],
    places: [],
    tags: [],
    tagNames: [],
    fields: [],
    refs: [],
    queries: [],
    results: [],
    related: [],
    globals: [],
    ...names,
  }
}

/** Both hooks that read the days, mounted as every window mounts them; what the calendar shows is read back through `api`. */
function mount() {
  const api: { days: readonly CalendarDay[] | null } = { days: null }
  function Probe() {
    api.days = useCalendarDays().days
    useDayYearCss()
    return null
  }
  render(
    <DataVersionProvider
      fetchLists={(ids) => Promise.resolve(ids.map(() => []))}
      fetchRows={(pairs) => Promise.resolve(pairs.map(() => null))}
      answered={() => 0}
    >
      <Probe />
    </DataVersionProvider>,
  )
  return api
}

beforeEach(() => {
  listCalendarDays.mockReset()
  listCalendarDays.mockResolvedValue([day(yearBlockId(2026))])
  getChildren.mockResolvedValue([])
  getChildrenOf.mockResolvedValue([])
  resetHeard()
  vi.useRealTimers()
})

describe('the Calendar days land by their own global alone', () => {
  it('a note on a day, or a row that links to the day alone, reads no days again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mount()
    await waitFor(() => {
      expect(listCalendarDays).toHaveBeenCalledTimes(2)
    })
    act(() => {
      bridgeHear(changeSet(1, { blocks: [DAY] }), false)
    })
    act(() => {
      bridgeHear(changeSet(2, { places: [DAY] }), false)
    })
    // Past the refresh the hook schedules for itself, which would read them again.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REFRESH_MS + 1)
    })
    expect(listCalendarDays).toHaveBeenCalledTimes(2)
  })

  it('the days global reads them again, once per hook', async () => {
    mount()
    await waitFor(() => {
      expect(listCalendarDays).toHaveBeenCalledTimes(2)
    })
    act(() => {
      bridgeHear(changeSet(1, { globals: ['days'] }), false)
    })
    await waitFor(() => {
      expect(listCalendarDays).toHaveBeenCalledTimes(4)
    })
  })

  it('a month moved to another year shows its new year', async () => {
    const api = mount()
    await waitFor(() => {
      expect(api.days?.[0]?.yearId).toBe(yearBlockId(2026))
    })
    listCalendarDays.mockResolvedValue([day(yearBlockId(2025))])
    act(() => {
      bridgeHear(changeSet(1, { globals: ['days'] }), false)
    })
    await waitFor(() => {
      expect(api.days?.[0]?.yearId).toBe(yearBlockId(2025))
    })
  })
})

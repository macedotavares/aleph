// A past version's Calendar page reads the days that version holds. A read
// that fails leaves every day greyed out, so it says why in the console
// (CH3 step 1, aleph/catch-explains): before, the failure went unseen.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { CalendarDay } from '@aleph/shared'
import { useCalendarDayNav } from './useCalendarDayNav.js'

const { listCalendarDays } = vi.hoisted(() => ({ listCalendarDays: vi.fn<() => Promise<CalendarDay[]>>() }))

vi.mock('../services/local-data-service.js', () => ({ localDataService: { listCalendarDays } }))
vi.mock('../contexts/HistoryContext.js', () => ({ useHistoryInView: () => true }))

afterEach(() => {
  vi.restoreAllMocks()
  listCalendarDays.mockReset()
})

describe("a past version's days", () => {
  it('a read that fails is logged, and no day is offered', async () => {
    const failure = new Error('the version is gone')
    listCalendarDays.mockRejectedValue(failure)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useCalendarDayNav(new Date(2026, 2, 14), () => {}))
    await waitFor(() => {
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('[calendar]'), failure)
    })
    expect(result.current.pastDays).toBeNull()
  })
})

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CalendarDay } from '@aleph/shared'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { isoOf } from '../lib/day-stream.js'
import { localDataService } from '../services/local-data-service.js'

/** Where a day's buttons and picker take the page: a day's ids, from the top. */
type OnNavigateToDate = (path: { dayId: string; monthId: string; yearId: string }) => void

/**
 * A Calendar page's buttons and picker: the day before and after the one
 * shown, today, a date picked, and in a past version the days it holds.
 */
export function useCalendarDayNav(currentDate: Date | null, onNavigateToDate: OnNavigateToDate | undefined) {
  const navigateByOffset = useCallback(
    async (offsetDays: number) => {
      if (!currentDate || !onNavigateToDate) return
      const target = new Date(currentDate)
      target.setDate(target.getDate() + offsetDays)
      const path = await localDataService.getOrCreateDate(target.getFullYear(), target.getMonth() + 1, target.getDate())
      onNavigateToDate(path)
    },
    [currentDate, onNavigateToDate],
  )

  const navigateToToday = useCallback(async () => {
    if (!onNavigateToDate) return
    const path = await localDataService.getOrCreateToday()
    onNavigateToDate(path)
  }, [onNavigateToDate])

  const navigateToDate = useCallback(
    async (year: number, month: number, day: number) => {
      if (!onNavigateToDate) return
      const path = await localDataService.getOrCreateDate(year, month, day)
      onNavigateToDate(path)
    },
    [onNavigateToDate],
  )

  // In a past version the buttons and the picker reach only the days it
  // holds, read from it, so nothing is made: getting a day made one in the
  // version's copy, a page that exists nowhere, its history one version long
  // (your answer, 2026-10-18). The days it lacks are greyed out.
  const inPast = useHistoryInView()
  const [pastDays, setPastDays] = useState<Map<string, CalendarDay> | null>(null)
  useEffect(() => {
    if (!inPast) return
    let cancelled = false
    void localDataService
      .listCalendarDays()
      .then((days) => {
        if (!cancelled) setPastDays(new Map(days.map((d) => [d.iso, d])))
      })
      .catch((e: unknown) => {
        console.error('[calendar] reading the days of the version in view failed', e)
      })
    return () => {
      cancelled = true
    }
  }, [inPast])
  const pastIsos = useMemo(() => (pastDays === null ? [] : [...pastDays.keys()].sort()), [pastDays])
  const currentIso = currentDate ? isoOf(currentDate) : null
  const pastPrev = currentIso === null ? undefined : pastIsos.filter((iso) => iso < currentIso).at(-1)
  const pastNext = currentIso === null ? undefined : pastIsos.find((iso) => iso > currentIso)
  const pastToday = pastDays?.has(isoOf(new Date())) === true
  const goToPastDay = useCallback(
    (iso: string | undefined) => {
      const day = iso === undefined ? undefined : pastDays?.get(iso)
      if (day === undefined || !onNavigateToDate) return
      onNavigateToDate({ dayId: day.blockId, monthId: day.monthId, yearId: day.yearId })
    },
    [pastDays, onNavigateToDate],
  )

  return { navigateByOffset, navigateToToday, navigateToDate, inPast, pastDays, pastPrev, pastNext, pastToday, goToPastDay }
}

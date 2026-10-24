import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalendarDay } from '@aleph/shared'
import { DAYS_BLOCK_ID } from '@aleph/shared'
import { useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { DAYS_TOPIC } from '../lib/land-changes.js'
import { useShownCheck } from '../lib/shown-check.js'

/** How long a run of writes settles before the days are read again. */
const REFRESH_MS = 400

/**
 * Every calendar day, in date order, for the continuous calendar (VZ2,
 * docs/plans/virtualization.md): null until the first read. Read again
 * once a run of writes under the Calendar settles (EA6), so a day made
 * anywhere takes its place; `refresh` reads at once, for a
 * day the list itself just made.
 */
export function useCalendarDays(): { days: readonly CalendarDay[] | null; refresh: () => Promise<void> } {
  const graphVersion = useTopicVersion(DAYS_TOPIC)
  const [days, setDays] = useState<readonly CalendarDay[] | null>(null)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const refresh = useCallback(async () => {
    try {
      const list = await localDataService.listCalendarDays()
      if (alive.current) setDays((prev) => (prev !== null && sameDays(prev, list) ? prev : list))
    } catch {
      // The list keeps the days it shows.
    }
  }, [])
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      void refresh()
      return
    }
    const timer = setTimeout(() => { void refresh() }, REFRESH_MS)
    return () => clearTimeout(timer)
  }, [graphVersion, refresh])
  useShowDays(days)
  useShownCheck(days === null ? null : 'the calendar days', () => localDataService.listCalendarDays(), days)
  return { days, refresh }
}

/**
 * What a read of the days shows, for a change set to land on it (EA6): the
 * days, and the lists a day, a month or a year comes into.
 */
export function useShowDays(days: readonly CalendarDay[] | null): void {
  const list = days ?? []
  useShowBlocks(
    days === null ? null : DAYS_TOPIC,
    list.map((d) => d.blockId),
    [DAYS_BLOCK_ID, ...new Set(list.flatMap((d) => [d.yearId, d.monthId]))],
  )
}

function sameDays(a: readonly CalendarDay[], b: readonly CalendarDay[]): boolean {
  return a.length === b.length && a.every((d, i) => {
    const e = b[i]!
    return d.blockId === e.blockId && d.placementId === e.placementId && d.iso === e.iso && d.monthId === e.monthId
  })
}

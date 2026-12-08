import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalendarDay } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { DAYS_TOPIC } from '../lib/land-changes.js'
import { useShownCheck } from '../lib/shown-check.js'
import { present } from '@aleph/shared'

/** How long a run of writes settles before the days are read again. */
export const REFRESH_MS = 400

/**
 * Every calendar day, in date order, for the continuous calendar (VZ2,
 * docs/plans/virtualization.md): null until the first read. Read again
 * once a change set names `days` and the writes settle (EA6, E110): a day,
 * month or year came, went or moved, or a day's date changed. A note, the
 * times or a mention on a day leave the list as it is. `refresh` reads at
 * once, for a day the list itself just made.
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
      // why: the list keeps the days it shows.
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
    return () => { clearTimeout(timer) }
  }, [graphVersion, refresh])
  useShownCheck(days === null ? null : 'the calendar days', () => localDataService.listCalendarDays(), days)
  return { days, refresh }
}

function sameDays(a: readonly CalendarDay[], b: readonly CalendarDay[]): boolean {
  return a.length === b.length && a.every((d, i) => {
    const e = present(b[i])
    return d.blockId === e.blockId && d.placementId === e.placementId && d.iso === e.iso && d.monthId === e.monthId && d.yearId === e.yearId
  })
}

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalendarDay } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'

/** How long a run of writes settles before the days are read again. */
const REFRESH_MS = 400

/**
 * Every calendar day, in date order, for the continuous calendar (VZ2,
 * docs/plans/virtualization.md): null until the first read. Read again
 * once a run of writes settles (every write bumps `GRAPH_CHANGED_TOPIC`),
 * so a day made anywhere takes its place; `refresh` reads at once, for a
 * day the list itself just made.
 */
export function useCalendarDays(): { days: readonly CalendarDay[] | null; refresh: () => Promise<void> } {
  const graphVersion = useTopicVersion(GRAPH_CHANGED_TOPIC)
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
  return { days, refresh }
}

function sameDays(a: readonly CalendarDay[], b: readonly CalendarDay[]): boolean {
  return a.length === b.length && a.every((d, i) => {
    const e = b[i]!
    return d.blockId === e.blockId && d.placementId === e.placementId && d.iso === e.iso && d.monthId === e.monthId
  })
}

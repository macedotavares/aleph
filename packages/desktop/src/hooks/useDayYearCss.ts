import { useEffect, useMemo, useRef, useState } from 'react'
import type { CalendarDay } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'
import { dayYearCss } from '../lib/day-years.js'

/** How long a run of writes settles before the days are read again. */
const REFRESH_MS = 400

/**
 * The stylesheet that draws a year after each link to a day outside this
 * year (lib/day-years.ts). The days are read again after the main process
 * writes (every write bumps `GRAPH_CHANGED_TOPIC`), once a run of writes
 * settles, as the link tints are, since a mention of a new date makes its
 * day.
 */
export function useDayYearCss(): string {
  const graphVersion = useTopicVersion(GRAPH_CHANGED_TOPIC)
  const [days, setDays] = useState<readonly CalendarDay[]>([])
  const first = useRef(true)
  useEffect(() => {
    let cancelled = false
    const read = () => {
      localDataService
        .listCalendarDays()
        .then((list) => { if (!cancelled) setDays(list) })
        .catch(() => {
          // The links keep the years they show.
        })
    }
    if (first.current) {
      first.current = false
      read()
      return () => { cancelled = true }
    }
    const timer = setTimeout(read, REFRESH_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [graphVersion])
  // This year, read when the days are: a year that turns while Aleph runs
  // takes the next write to show.
  return useMemo(() => dayYearCss(days, new Date().getFullYear()), [days])
}

// Whether a search node's panel says its "this day" has no day to read
// (#1587, docs/plans/day-search-clause.md, D18): the search sits on no
// Calendar day, so a clause on this day lists nothing there.

import { useEffect, useState } from 'react'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { searchDayOf } from '../lib/calendar-ipc.js'
import { drawnEntry } from '../lib/drawn-rows.js'

/**
 * True once the main process answers that the search `blockId` sits on no
 * day, while its query `holds` a clause on this day. False while the answer
 * is pending, so the note never flashes; and for a row a day draws, which
 * sits on its day by construction. Asked again each time the search's
 * topic moves (a move, a query changed).
 */
export function useThisDayNote(blockId: string, holds: boolean): boolean {
  const version = useTopicVersion(`search:${blockId}`)
  const asks = holds && drawnEntry(blockId) === undefined
  const [onNoDay, setOnNoDay] = useState<{ blockId: string; none: boolean } | null>(null)
  useEffect(() => {
    if (!asks) return
    let cancelled = false
    void searchDayOf(blockId).then((day) => {
      if (!cancelled) setOnNoDay({ blockId, none: day === null })
    })
    return () => {
      cancelled = true
    }
  }, [asks, blockId, version])
  return asks && onNoDay?.blockId === blockId && onNoDay.none
}

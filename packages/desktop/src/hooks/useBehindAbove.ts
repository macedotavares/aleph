// The node a page sits inside whose readers have an older version (backlog
// #2170): its page says Release changes… at the end of the path. The page's own
// ancestors say which node that is, so a page jumped to from a search, which
// shows no path, says it too. They are read only while some node's readers are
// behind.

import { useEffect, useState } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { localDataService } from '../services/local-data-service.js'
import { usePublishedView } from './usePublished.js'

/** The nearest node above `page` (its ancestors come outermost first) with changes its readers don't have, or null. */
export function useBehindAbove(page: string): string | null {
  const { changed } = usePublishedView()
  const { version } = useDataVersion()
  const inPast = useHistoryInView()
  const asks = changed.length > 0 && !inPast
  const [read, setRead] = useState<{ page: string; above: readonly string[] }>({ page: '', above: [] })
  useEffect(() => {
    if (!asks) return
    let live = true
    void localDataService.getBlockAncestors(page).then(
      (above) => {
        if (live) setRead({ page, above })
      },
      () => {
        // why: a page whose place can't be read says nothing of its readers.
      },
    )
    return () => {
      live = false
    }
  }, [asks, page, version])
  if (!asks || read.page !== page) return null
  return read.above.filter((id) => changed.includes(id)).at(-1) ?? null
}

// The node a page sits inside whose readers have an older version (backlog
// #2170): its page says Release changes… at the end of the path. The page's own
// ancestors say which node that is, so a page jumped to from a search, which
// shows no path, says it too. A page everyone can view speaks for itself, in the
// line under its title. They are read only while some node's readers are
// behind.

import { useEffect, useState } from 'react'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { localDataService } from '../services/local-data-service.js'
import { useBlock } from './useBlock.js'
import { usePublishedView } from './usePublished.js'

/** The nearest node above `page` that everyone can view: its release is the one the page goes out with. */
async function publicAbove(page: string): Promise<string | null> {
  const above = await localDataService.getBlockAncestors(page)
  const blocks = await Promise.all(above.map((id) => localDataService.getBlock(id)))
  // They come outermost first.
  return blocks.filter((block) => block.published !== undefined).at(-1)?.id ?? null
}

/** The node everyone can view that `page` sits in, while its readers don't have its changes; else null. */
export function useBehindAbove(page: string): string | null {
  const { changed } = usePublishedView()
  const { version } = useDataVersion()
  const inPast = useHistoryInView()
  const asked = changed.length > 0 && !inPast
  const { block } = useBlock(page, asked)
  const asks = asked && block !== null && block.published === undefined
  const [read, setRead] = useState<{ page: string; above: string | null }>({ page: '', above: null })
  useEffect(() => {
    if (!asks) return
    let live = true
    void publicAbove(page).then(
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
  if (!asks || read.page !== page || read.above === null) return null
  return changed.includes(read.above) ? read.above : null
}

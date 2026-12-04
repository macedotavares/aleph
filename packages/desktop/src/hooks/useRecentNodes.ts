import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { linkTargetsOf, useShowBlocks, useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'

/** How long after a view or a write Recent reads again: the view's report lands first. */
const SETTLE_MS = 250

/** Recent's rows, read again when a change set names one of their blocks (EA6). */
const RECENT_TOPIC = 'recent'

/**
 * The sidebar's Recent (TASKS.md, Sidebar, 2026-10-18): the last `limit`
 * distinct nodes opened, the latest first, the page in view included, as
 * the walk log has them. Read again as the view changes and after a write
 * to one of them (a node trashed, a name changed).
 */
export function useRecentNodes(limit: number): BlockWithPlacement[] {
  const { view } = useNavigationContext()
  const writes = useTopicVersion(RECENT_TOPIC)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      localDataService
        .listRecentNodes(limit)
        .then((rows) => { if (!cancelled) setItems(rows) })
        .catch(() => { /* why: the list keeps what it shows. */ })
    }, SETTLE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [view, writes, limit])
  // Its order is the walk log's, which no change set names: the window's
  // check leaves it out. Its rows draw their links' tags (R4), as a list's do.
  useShowBlocks(RECENT_TOPIC, items.map((row) => row.block.id), [], linkTargetsOf(items))
  return items
}

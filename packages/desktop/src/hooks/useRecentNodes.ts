import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { GRAPH_CHANGED_TOPIC } from '../services/data-version-bridge.js'
import { localDataService } from '../services/local-data-service.js'

/** How long after a view or a write Recent reads again: the view's report lands first. */
const SETTLE_MS = 250

/**
 * The sidebar's Recent (TASKS.md, Sidebar, 2026-10-18): the last `limit`
 * distinct nodes opened, the latest first, the page in view included, as
 * the walk log has them. Read again as the view changes and after writes
 * (a node trashed, a name changed).
 */
export function useRecentNodes(limit: number): BlockWithPlacement[] {
  const { view } = useNavigationContext()
  const writes = useTopicVersion(GRAPH_CHANGED_TOPIC)
  const [items, setItems] = useState<BlockWithPlacement[]>([])
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      localDataService
        .listRecentNodes(limit)
        .then((rows) => { if (!cancelled) setItems(rows) })
        .catch(() => {})
    }, SETTLE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [view, writes, limit])
  return items
}

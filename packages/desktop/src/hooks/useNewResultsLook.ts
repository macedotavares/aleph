import { useEffect, useSyncExternalStore } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useHistoryInView } from '../contexts/HistoryContext.js'
import { beginLook, endLook, isNewResult, showLook, subscribeLooks } from '../lib/new-results.js'

/**
 * A look at a search node's results (backlog #132,
 * docs/plans/new-since-you-looked.md), from where they show: its page or its
 * open row. `nodeId` is null while they are not on screen. A past version in
 * view (History) is no look.
 */
export function useNewResultsLook(nodeId: string | null, items: readonly BlockWithPlacement[], loading: boolean): void {
  const inHistory = useHistoryInView()
  const looking = inHistory ? null : nodeId
  useEffect(() => {
    if (looking === null) return undefined
    beginLook(looking)
    return () => {
      endLook(looking)
    }
  }, [looking])
  useEffect(() => {
    if (looking === null || loading) return
    showLook(
      looking,
      items.map((i) => i.block.id),
    )
  }, [looking, loading, items])
}

/** Whether the row, a result of its parent, is new since the parent's last look. */
export function useNewResultMark(parentId: string | null | undefined, blockId: string | undefined): boolean {
  return useSyncExternalStore(subscribeLooks, () => isNewResult(parentId, blockId))
}

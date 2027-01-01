import { useSyncExternalStore } from 'react'
import type { PublishedView } from '@aleph/shared'
import { publishedDataService, publishedView, subscribePublished } from '../services/published-data-service.js'

// The published service's view in a component (docs/plans/n4-publish.md,
// step 11). A component reads and calls the published layer through this hook
// module, and never names it.

/** The published service's calls, as the flow, the mark and Settings make them. */
export const publishedCalls = publishedDataService

/** The publishing view, kept current. */
export function usePublishedView(): PublishedView {
  return useSyncExternalStore(subscribePublished, publishedView)
}

/**
 * How one row stands against its public copy. `published` is the row's own
 * fact, the instance its mark names. The snapshot is this row's answer alone,
 * so a change of the view renders again only the rows whose answer moved.
 */
export function usePublishedState(blockId: string, published: string | undefined): 'none' | 'in-step' | 'changed' | 'taken-down' {
  return useSyncExternalStore(subscribePublished, () => {
    if (published === undefined) return 'none'
    if (publishedView().takenDown.includes(blockId)) return 'taken-down'
    return publishedView().changed.includes(blockId) ? 'changed' : 'in-step'
  })
}

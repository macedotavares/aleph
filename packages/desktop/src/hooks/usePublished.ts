import { useSyncExternalStore } from 'react'
import type { PublishedView } from '@aleph/shared'
import { publishedDataService, publishedView, publishingAvailable, subscribePublished } from '../services/published-data-service.js'

// The published service's view in a component (docs/plans/n4-publish.md,
// step 11). A component reads and calls the published layer through this hook
// module, and never names it.

export { publishingAvailable }

/** The published service's calls, as the flow, the mark and Settings make them. */
export const publishedCalls = publishedDataService

/** The publishing view, kept current. */
export function usePublishedView(): PublishedView {
  return useSyncExternalStore(subscribePublished, publishedView)
}

/** Whether the published layer answers, kept current: a row's menu offers publishing only then, where `publishingAvailable` too, and renders again only when it turns. */
export function usePublishingOn(): boolean {
  return useSyncExternalStore(subscribePublished, () => publishedView().on)
}

/**
 * How one row stands against its public copy. `published` is the row's own
 * fact, the instance its mark names. The snapshot is this row's answer alone,
 * so a change of the view renders again only the rows whose answer moved.
 */
export function usePublishedState(blockId: string, published: string | undefined): 'none' | 'in-step' | 'changed' {
  return useSyncExternalStore(subscribePublished, () => {
    if (published === undefined) return 'none'
    return publishedView().changed.includes(blockId) ? 'changed' : 'in-step'
  })
}

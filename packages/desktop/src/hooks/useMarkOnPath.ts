// What a page's path says of the node it is inside: that its readers don't
// have the latest (backlog #2170), or that anyone with its link can open it
// (backlog #2193). The node says so itself on its row and its page
// (`PublishedMark.tsx`); a page further in says it on its path.

import { useMemo, useSyncExternalStore } from 'react'
import { publishedView, subscribePublished } from '../services/published-data-service.js'
import { windowSharedNodes, type SharedNodesStore } from '../services/shared-nodes.js'
import { openByLink, readersBehind } from './useSharedNode.js'

/** A node whose readers have an older version. */
export interface Behind {
  blockId: string
  /** The globe for a public node, the link's icon for one read by its link. */
  icon: 'globe' | 'link'
}

type Held = 'behind' | 'open'

/** The nearest such node of `path`, a page's path from the outermost in: one whose readers are behind first, since that waits for a press. */
export function useMarkOnPath(path: readonly string[], store: SharedNodesStore = windowSharedNodes()): (Behind & { says: Held }) | null {
  const subscribe = useMemo(
    () => (heard: () => void) => {
      const stops = [subscribePublished(heard), store.subscribe(heard)]
      return () => {
        for (const stop of stops) stop()
      }
    },
    [store],
  )
  const isPublic = (id: string): boolean => publishedView().changed.includes(id)
  const behind = useSyncExternalStore(subscribe, () => path.filter((id) => isPublic(id) || readersBehind(id, store)).at(-1) ?? null)
  const open = useSyncExternalStore(subscribe, () => path.filter((id) => openByLink(id, store) !== null).at(-1) ?? null)
  if (behind !== null) return { blockId: behind, icon: isPublic(behind) ? 'globe' : 'link', says: 'behind' }
  return open === null ? null : { blockId: open, icon: 'link', says: 'open' }
}

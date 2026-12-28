// Whether a page is inside a node of this person's whose readers don't have
// the latest (backlog #2170). The node says so itself on its row and its page
// (`PublishedMark.tsx`); a page further in says it on its path.

import { useMemo, useSyncExternalStore } from 'react'
import { publishedView, subscribePublished } from '../services/published-data-service.js'
import { windowSharedNodes, type SharedNodesStore } from '../services/shared-nodes.js'
import { readersBehind } from './useSharedNode.js'

/** A node whose readers have an older version. */
export interface Behind {
  blockId: string
  /** The globe for a public node, the link's icon for one read by its link. */
  icon: 'globe' | 'link'
}

/** The nearest such node of `path`, a page's path from the outermost in; null when readers have the latest of them all. */
export function useBehindOnPath(path: readonly string[], store: SharedNodesStore = windowSharedNodes()): Behind | null {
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
  const node = useSyncExternalStore(subscribe, () => path.filter((id) => isPublic(id) || readersBehind(id, store)).at(-1) ?? null)
  return node === null ? null : { blockId: node, icon: isPublic(node) ? 'globe' : 'link' }
}

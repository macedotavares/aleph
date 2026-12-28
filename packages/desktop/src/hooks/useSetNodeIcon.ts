import { useCallback } from 'react'
import { setNodeIcon, setTagIcon } from '../services/node-looks.js'
import { bridgeBump } from '../services/data-version-bridge.js'
import { LOOKS_TOPIC } from '../lib/land-changes.js'

/**
 * Sets a node's icon, one emoji, or takes it away with null
 * (docs/plans/page-icons-and-covers.md): one undo step, shown at once in
 * every place the node's name is drawn.
 */
export function useSetNodeIcon(): (id: string, icon: string | null) => Promise<void> {
  return useCallback(async (id: string, icon: string | null) => {
    await setNodeIcon(id, icon)
    bridgeBump([LOOKS_TOPIC])
  }, [])
}

/** Sets the icon a tag gives its nodes, or takes it away with null (docs/plans/tag-icons.md): one undo step, shown at once on every node that draws it. */
export function useSetTagIcon(): (tagId: string, before: string | null, icon: string | null) => Promise<void> {
  return useCallback(async (tagId: string, before: string | null, icon: string | null) => {
    await setTagIcon(tagId, before, icon)
    bridgeBump([LOOKS_TOPIC])
  }, [])
}

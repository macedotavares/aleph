import { useCallback } from 'react'
import type { AncestorEntry } from '@aleph/shared'

/**
 * What an entry of a references list does with its absolute path: a click on
 * a crumb opens that ancestor, and a hoist from its row goes through the
 * `fullPath` channel. OutlineItem calls `onHoist` with `ancestorIds` it
 * expects to be relative to the current hoist (the outliner concatenates them
 * onto hoistStack), and an entry already carries an absolute path, so the
 * relative part is left empty: otherwise the hoist stack double-counts the
 * shared prefix.
 */
export function useEntryNavigation(
  ancestors: readonly AncestorEntry[],
  onNavigateAbsolute: (blockId: string, fullPath: string[]) => void,
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void,
) {
  const handleBreadcrumbClick = useCallback(
    (index: number) => {
      const target = ancestors[index]
      if (!target) return
      const path = ancestors.slice(0, index).map((a) => a.blockId)
      onNavigateAbsolute(target.blockId, path)
    },
    [ancestors, onNavigateAbsolute],
  )
  const handleHoist = useCallback(
    (blockId: string, _relativeAncestors: string[], fullPath?: string[]) => {
      onHoist(blockId, [], fullPath ?? _relativeAncestors)
    },
    [onHoist],
  )
  return { handleBreadcrumbClick, handleHoist }
}

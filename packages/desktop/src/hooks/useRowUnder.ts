import { useEffect, useState } from 'react'
import type { BlockWithPlacement } from '@aleph/shared'
import { useTopicVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { useShownCheck } from '../lib/shown-check.js'
import { present } from '@aleph/shared'

/**
 * A block's row under one parent: its placement there, placement count and
 * tags. Null while loading, or when the block has no placement under that
 * parent (a property value hoisted under its field's owner).
 *
 * The hoisted title reads its own row in the parent view through this, so
 * its menu can move and delete what the row would. It fetches on its own
 * rather than through `useChildren`, which consumes the prefetched lists
 * that hoisting stashes for the parent view, and reads the one row: the
 * parent's whole list, the Library's for a page in it, held the page's own
 * reads in the same round trip (156 ms, 2026-10-17).
 */
export function useRowUnder(blockId: string, parentId: string | null): BlockWithPlacement | null {
  // Its list changed, or its block did, or its counts (`block:<id>` lands
  // both, EA6).
  const childrenVersion = useTopicVersion(`children:${parentId ?? 'null'}`)
  const blockVersion = useTopicVersion(`block:${blockId}`)
  const [read, setRead] = useState<{ key: string; row: BlockWithPlacement | null } | null>(null)
  const key = `${parentId ?? ''}/${blockId}`

  useEffect(() => {
    if (parentId === null) {
      setRead({ key, row: null })
      return
    }
    let cancelled = false
    localDataService
      .getChildUnder(parentId, blockId)
      .then((found) => {
        if (!cancelled) setRead({ key, row: found })
      })
      .catch(() => {
        if (!cancelled) setRead({ key, row: null })
      })
    return () => { cancelled = true }
  }, [blockId, parentId, key, childrenVersion, blockVersion])

  const row = read?.row ?? null
  useShownCheck(
    parentId !== null && read?.key === key ? `the row of ${blockId} under ${parentId}` : null,
    () => localDataService.getChildUnder(present(parentId), blockId),
    row,
  )
  return row
}

import { useCallback } from 'react'
import { generateKeyBetween, type Placement } from '@aleph/shared'
import { useDataVersion } from '../contexts/DataVersion.js'
import { localDataService } from '../services/local-data-service.js'
import { recordMovePlacement } from '../services/history/index.js'

/**
 * `move to…` (O2, [126]): send a row's placement to the end of another
 * block's children, as one undoable step. The main process refuses a
 * destination inside the block itself; the promise rejects with its error.
 */
export function useMoveTo(): (placement: Placement, destinationId: string) => Promise<void> {
  const { bump } = useDataVersion()
  return useCallback(async (placement, destinationId) => {
    const children = await localDataService.getChildren(destinationId)
    const last = children[children.length - 1]?.placement.position ?? null
    const position = generateKeyBetween(last, null)
    await recordMovePlacement(
      placement.id,
      placement.parentId,
      placement.position,
      destinationId,
      position,
    )
    bump([`children:${placement.parentId}`, `children:${destinationId}`, `block:${placement.blockId}`])
  }, [bump])
}

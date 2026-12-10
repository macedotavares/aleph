import { generateNKeysBetween, present } from '@aleph/shared'
import { historyStore, recordReifyPlacementToWrapper } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'

/** Where a drag dropped: the list, the row that shows it, and the row to go before (last when null). */
interface CloneDrop {
  newParentId: string
  newParentPlacementId: string | null
  insertBeforePlacementId: string | null
}

/**
 * Option held at a drop (backlog #142), as the Finder copies on one: each
 * dragged node placed again in the drop's list, in the order dragged, and
 * the rows left where they were, as one undo step. Each placement is the
 * node's own, written `[[id:…]]`. A node the list holds already is left out
 * (a node appears at most once under one parent), and so is one the main
 * process refuses there. Dropped under a clone, they go under the wrapper it
 * becomes, as a drop's moves do. Returns the list they went into and the row
 * that shows it; null when none was placed.
 */
async function dropClones(blockIds: readonly string[], drop: CloneDrop): Promise<{ parentId: string; placementId: string | null } | null> {
  return historyStore.batch(
    'drop-clones',
    async () => {
      let { newParentId: parentId, newParentPlacementId: placementId, insertBeforePlacementId: before } = drop
      if (placementId !== null && (await localDataService.isClonePlacement(placementId))) {
        const wrapper = await recordReifyPlacementToWrapper(placementId, parentId)
        parentId = wrapper.block.id
        placementId = wrapper.placement.id
        before = null
      }
      const siblings = await localDataService.getChildren(parentId)
      const there = new Set(siblings.map((s) => s.block.id))
      const placing = [...new Set(blockIds)].filter((id) => !there.has(id))
      if (placing.length === 0) return null
      const found = before === null ? -1 : siblings.findIndex((s) => s.placement.id === before)
      const at = found === -1 ? siblings.length : found
      const keys = generateNKeysBetween(siblings[at - 1]?.placement.position ?? null, siblings[at]?.placement.position ?? null, placing.length)
      let placed = 0
      for (const [i, id] of placing.entries()) {
        try {
          await localDataService.createPlacement(id, parentId, present(keys[i]))
          placed++
        } catch (err: unknown) {
          // Refused there (the Library's top, a calendar level, a node into itself): the rest go on.
          console.error('a clone refused at its drop', err)
        }
      }
      return placed === 0 ? null : { parentId, placementId }
    },
    blockIds[0] ?? null,
  )
}

/** Option-drag's drop, for the outliner's drag (`useOutlinerDnD`): `dropClones`, the same function at every render. */
export function useDropClones(): typeof dropClones {
  return dropClones
}

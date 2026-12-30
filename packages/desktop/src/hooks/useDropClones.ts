import { present } from '@aleph/shared'
import { historyStore, recordReifyPlacementToWrapper } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { besideDrop, holdRowsAt, keysAt, placeOfDrop, type DroppedAt } from '../lib/new-row.js'
import { bridgeShownList } from '../services/data-version-bridge.js'

/** Where a drag dropped: the list, the row that shows it, and the rows it stands between. */
interface CloneDrop extends DroppedAt {
  newParentId: string
  newParentPlacementId: string | null
}

/**
 * Option held at a drop (backlog #142), as the Finder copies on one: each
 * dragged node placed again in the drop's list, in the order dragged, and
 * the rows left where they were, as one undo step. Each placement is the
 * node's own, written `[[id:…]]`. A node the list holds already is left out
 * (a node appears at most once under one parent), and so is one the main
 * process refuses there. Dropped under a clone, they go under the wrapper it
 * becomes, as a drop's moves do. Returns the list they went into, the row that
 * shows it, how many landed, how many it held already and the first refusal.
 */
async function dropClones(blockIds: readonly string[], drop: CloneDrop) {
  return historyStore.batch(
    'drop-clones',
    async () => {
      let { newParentId: parentId, newParentPlacementId: placementId } = drop
      let at: DroppedAt = drop
      if (placementId !== null && (await localDataService.isClonePlacement(placementId))) {
        const wrapper = await recordReifyPlacementToWrapper(placementId, parentId)
        parentId = wrapper.block.id
        placementId = wrapper.placement.id
        at = { insertBeforePlacementId: null }
      }
      const siblings = await localDataService.getChildren(parentId)
      const there = new Set(siblings.map((s) => s.block.id))
      const nodes = [...new Set(blockIds)]
      const placing = nodes.filter((id) => !there.has(id))
      const held = nodes.length - placing.length
      let refusal: { error: unknown } | null = null
      if (placing.length === 0) return { parentId, placementId, landed: 0, held, refusal }
      const keys = await keysAt(parentId, placeOfDrop(at, siblings, []), placing.length)
      const beside = besideDrop(at, bridgeShownList(parentId) ?? [], [])
      const placed: string[] = []
      for (const [i, id] of placing.entries()) {
        try {
          await localDataService.createPlacement(id, parentId, present(keys[i]))
          placed.push(id)
        } catch (err: unknown) {
          // Refused there (the Library's top, a calendar level, a node into itself): the rest go on.
          console.error('a clone refused at its drop', err)
          refusal ??= { error: err }
        }
      }
      await holdRowsAt(parentId, placed, beside)
      return { parentId, placementId, landed: placed.length, held, refusal }
    },
    blockIds[0] ?? null,
  )
}

/** Option-drag's drop, for the outliner's drag (`useOutlinerDnD`): `dropClones`, the same function at every render. */
export function useDropClones(): typeof dropClones {
  return dropClones
}

import type { BlockKind, SearchQuery } from '@aleph/shared'

// One user-facing mutation, with enough state to forward-apply and inverse-apply
// without further reads. Replay uses the raw (non-recording) data service.
export type Command =
  | {
      kind: 'updateBlock'
      blockId: string
      before: string
      after: string
      beforeKind: BlockKind | null
      afterKind: BlockKind | null
    }
  // The forward path was a `createBlock(content, type, parent, position)` whose
  // result we captured. Undo trashes the block; redo restores it (Rust trash is
  // a row in the trash table — the block, placement, and its content survive).
  | {
      kind: 'createBlock'
      blockId: string
      placementId: string
      parentId: string | null
      position: string
      content: string
      blockType: string | null
    }
  | { kind: 'trashBlock'; blockId: string }
  | {
      kind: 'createPlacement'
      placementId: string
      blockId: string
      parentId: string | null
      position: string
      isReference?: boolean
    }
  | {
      kind: 'removePlacement'
      placementId: string
      blockId: string
      parentId: string | null
      position: string
    }
  | {
      kind: 'movePlacement'
      placementId: string
      oldParentId: string | null
      oldPos: string
      newParentId: string | null
      newPos: string
    }
  | { kind: 'addTag'; blockId: string; tag: string }
  | { kind: 'removeTag'; blockId: string; tag: string }
  | { kind: 'addTagProperty'; tag: string; propertyId: string }
  | { kind: 'removeTagProperty'; tag: string; propertyId: string }
  | {
      kind: 'setBlockKind'
      blockId: string
      before: BlockKind | null
      after: BlockKind | null
    }
  | {
      kind: 'setSearchQuery'
      blockId: string
      before: SearchQuery | null
      after: SearchQuery | null
    }
  | {
      kind: 'setBlockProperty'
      blockId: string
      key: string
      before: string | null
      after: string
      source: string
    }
  | {
      kind: 'addPropertyValue'
      valueId: string
      propertyId: string
      value: string
      refBlockId: string | null
    }
  | {
      kind: 'removePropertyValue'
      valueId: string
      propertyId: string
      value: string
      refBlockId: string | null
    }
  | {
      kind: 'reorderPropertyValues'
      propertyId: string
      before: string[]
      after: string[]
    }
  | {
      kind: 'rebindPropertyValueRef'
      valueId: string
      oldRefBlockId: string | null
      oldLabel: string
      newRefBlockId: string
      newLabel: string
    }
  // ConvertToClone: trashes the container block and adds a placement (and
  // possibly a library placement) of the referenced block. Inverse:
  //   restoreBlock(containerBlockId)
  //   if newPlacementWasCreated: removePlacement(newPlacementId)
  //   if libraryPlacementWasCreated: removePlacement(libraryPlacementId)
  | {
      kind: 'convertToClone'
      containerPlacementId: string
      containerBlockId: string
      referencedBlockId: string
      newPlacementId: string
      newPlacementWasCreated: boolean
      libraryPlacementId: string | null
      libraryPlacementWasCreated: boolean
      libraryPosition: string
    }
  | {
      kind: 'linkUnlinkedMention'
      blockId: string
      beforeContent: string
      afterContent: string
    }
  // ReifyPlacementToWrapper: a placement that was pointing at canonical X is
  // swapped to point at a fresh wrapper block W with content `[[id:X][label]]`.
  // Inverse:
  //   convertToClone(placementId, wrapperBlockId, libraryPosition) — collapses
  //   the empty wrapper back into a placement of X. Replay forward calls
  //   reifyPlacementToWrapper directly; the wrapper id is not the same on
  //   redo (Rust mints a fresh uuid), so we update `wrapperBlockId` after
  //   redo so a subsequent undo targets the right block.
  | {
      kind: 'reifyPlacementToWrapper'
      placementId: string
      canonicalBlockId: string
      wrapperBlockId: string
      libraryPosition: string
    }

/** A grouped sequence of commands that undo/redo together. */
export interface Batch {
  label: string
  commands: Command[]
  /** Block id that should be focused after replaying this batch. */
  primaryBlockId: string | null
}

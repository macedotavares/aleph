import { useCallback, useEffect, useState } from 'react'
import {
  CONTAINER_KINDS,
  FIELDS_KIND,
  PROPERTIES_BLOCK_ID,
  TEMPLATE_KIND,
  type BlockKind,
  type TagContainerKind,
} from '@aleph/shared'
import { usePropertyDefinitionTypes } from '../contexts/PropertyDefinitionsContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { PINNED_BUMP_TOPIC, useIsPinned } from '../hooks/usePinnedBlocks.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { materializeSearchAsPlain } from '../services/search-node.js'

// What the right-click menu offers for a block, derived from the BLOCK.
//
// It used to be derived from the calling surface: `OutlineItem` passed seven
// entries, `PropertyValueOutlineItem` passed three, and the difference was
// invisible until someone tried to turn a property value into a search node
// and found the entry missing. That is §10a case B of the tag & property
// outline program, set as an acceptance test by the user:
//
//   "I should be able to create search nodes as values in property fields,
//    just like i can in a regular outline. AGAIN, that feature parity
//    between regular outline mode and all the outline-looking UI that's
//    been elluding us forever."
//
// A surface still says what it cannot do — a value cell has no tag input and
// deletes a VALUE rather than the block — but it says so by name, and
// everything it does not mention it simply gets.
export interface BlockMenuActions {
  onPin?: (() => void) | undefined
  onUnpin?: (() => void) | undefined
  onShowInGraph?: (() => void) | undefined
  onTurnIntoSearch?: (() => void) | undefined
  onTurnIntoPlain?: (() => void) | undefined
  onTurnIntoFields?: (() => void) | undefined
  onTurnIntoTemplate?: (() => void) | undefined
}

export interface BlockMenuOptions {
  /** Anchors and other protected blocks offer none of this. */
  protectedBlock?: boolean
  /**
   * The block's kind is not the user's to change here: a calendar day is
   * generated from the calendar, so it cannot become a search node.
   */
  kindFixed?: boolean
  /** Called after a kind change, so the surface can reveal what appeared. */
  onKindChanged?: (() => void) | undefined
  /**
   * The row sits on a tag page, where it may be able to become the tag's
   * Fields or Template. Only then is the main process asked — the answer
   * depends on which containers the tag already has.
   */
  onTagPage?: boolean
}

export function useBlockMenuActions(
  blockId: string,
  blockKind: string | null,
  opts: BlockMenuOptions = {},
): BlockMenuActions {
  const { bump } = useDataVersion()
  const { navigateToGraphFocused } = useNavigationContext()
  const isPinned = useIsPinned(blockId)
  const { protectedBlock = false, kindFixed: surfaceKindFixed = false, onKindChanged, onTagPage = false } = opts
  const isSearchKind = blockKind === 'search'
  // A container (Fields, Template, Options) is identified by its kind, so
  // turning one into a search node would erase a tag's schema, its template
  // or a property's options in one click. A definition is written as a
  // synthesised heading that has no room for a kind at all. Neither is
  // offered the conversion; the main process refuses it as well.
  const definitionTypes = usePropertyDefinitionTypes()
  const kindIsFixed =
    surfaceKindFixed ||
    (blockKind !== null && CONTAINER_KINDS.includes(blockKind as BlockKind)) ||
    (definitionTypes?.has(blockId) ?? false)

  const turnIntoSearch = useCallback(async () => {
    await historyStore.batch('turn-into-search', async () => {
      await localDataService.setBlockKind(blockId, 'search')
      await localDataService.setSearchQuery(blockId, { filter: null })
      // Existing content becomes the title. An empty row stays empty and
      // shows UNTITLED_SEARCH_LABEL as its placeholder.
    }, blockId)
    onKindChanged?.()
    bump([`block:${blockId}`, `search:${blockId}`])
  }, [blockId, bump, onKindChanged])

  // The results become reference children, so a search turned plain keeps
  // what it found — on every surface, since that is about the block.
  const turnIntoPlain = useCallback(async () => {
    await materializeSearchAsPlain(blockId)
    onKindChanged?.()
    bump([`block:${blockId}`, `children:${blockId}`, `search:${blockId}`])
  }, [blockId, bump, onKindChanged])

  // "Turn into Fields / Template" (decision C3's menu half). Asked again on
  // every global bump, which is what adding or removing a container sends.
  const { version } = useDataVersion()
  const [promotions, setPromotions] = useState<TagContainerKind[]>([])
  useEffect(() => {
    if (!onTagPage || blockKind !== null) {
      setPromotions([])
      return
    }
    let cancelled = false
    localDataService
      .tagChildPromotions(blockId)
      .then((kinds) => { if (!cancelled) setPromotions(kinds) })
      .catch(() => { if (!cancelled) setPromotions([]) })
    return () => { cancelled = true }
  }, [blockId, blockKind, onTagPage, version])

  const turnIntoContainer = useCallback(async (kind: TagContainerKind) => {
    const receipt = await localDataService.promoteTagChild(blockId, kind)
    historyStore.run({ kind: 'settleTagChild', receipt }, blockId)
    onKindChanged?.()
    bump()
  }, [blockId, bump, onKindChanged])

  const canPin = !protectedBlock && blockId !== PROPERTIES_BLOCK_ID

  return {
    onPin: canPin && !isPinned
      ? async () => {
          await localDataService.pinBlock(blockId)
          bump([PINNED_BUMP_TOPIC])
        }
      : undefined,
    onUnpin: canPin && isPinned
      ? async () => {
          await localDataService.unpinBlock(blockId)
          bump([PINNED_BUMP_TOPIC])
        }
      : undefined,
    onShowInGraph: protectedBlock ? undefined : () => navigateToGraphFocused(blockId),
    onTurnIntoSearch: !isSearchKind && !protectedBlock && !kindIsFixed ? turnIntoSearch : undefined,
    onTurnIntoPlain: isSearchKind && !surfaceKindFixed ? turnIntoPlain : undefined,
    onTurnIntoFields: promotions.includes(FIELDS_KIND) ? () => turnIntoContainer(FIELDS_KIND) : undefined,
    onTurnIntoTemplate: promotions.includes(TEMPLATE_KIND) ? () => turnIntoContainer(TEMPLATE_KIND) : undefined,
  }
}

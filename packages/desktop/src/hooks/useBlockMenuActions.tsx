import { useCallback, useEffect, useState, type RefObject } from 'react'
import {
  ANCHOR_BLOCK_IDS,
  CODE_KIND,
  CONTAINER_KINDS,
  FIELDS_KIND,
  PROPERTIES_BLOCK_ID,
  TEMPLATE_KIND,
  TRAIL_KIND,
  blockUrl,
  type BlockKind,
  type Placement,
  type TagContainerKind,
} from '@aleph/shared'
import { usePropertyDefinitionTypes } from '../contexts/PropertyDefinitionsContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { PINNED_BUMP_TOPIC, useIsPinned } from '../hooks/usePinnedBlocks.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { materializeSearchAsPlain } from '../services/search-node.js'
import { flushEdit, turnIntoCode, turnIntoText } from '../services/code-block.js'
import { turnIntoTrail, unmakeTrail } from '../services/trail.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { useIsTagBlock } from './useTagColors.js'
import { useHistory } from '../contexts/HistoryContext.js'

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
  /** The block's aleph://id/<uuid> link to the clipboard (packages/shared/src/url-scheme.ts). */
  onCopyLink?: (() => void) | undefined
  /** The node's page as it was, version by version (H2, docs/plans/history.md). */
  onShowHistory?: (() => void) | undefined
  onTurnIntoSearch?: (() => void) | undefined
  onTurnIntoPlain?: (() => void) | undefined
  onTurnIntoTrail?: (() => void) | undefined
  onTurnIntoFields?: (() => void) | undefined
  onTurnIntoTemplate?: (() => void) | undefined
  // Code blocks (C3): a plain row into one, one back into rows, and its
  // language picker.
  onTurnIntoCode?: (() => void) | undefined
  onTurnIntoText?: (() => void) | undefined
  onPickLanguage?: (() => void) | undefined
  /**
   * The block may have other names (docs/plans/other-names.md): not an
   * anchor, a tag, a field, a container, a code block, a day or a block with
   * no place of its own here. The surface opens the names editor.
   */
  otherNamesAllowed: boolean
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
  /**
   * The editor holding the block's text, when the surface has one: a kind
   * change that rewrites the text saves what it holds first, and reads it.
   */
  editorRef?: RefObject<HTMLElement | null> | undefined
  /** Where "Turn into text" puts a code block's further lines: after this placement. */
  placement?: Placement | null | undefined
  /** Opens the code block's language picker, where the surface draws one. */
  onPickLanguage?: (() => void) | undefined
  /** The block's name is not the user's to give others here: a day's is its date. */
  namesFixed?: boolean
}

export function useBlockMenuActions(
  blockId: string,
  blockKind: string | null,
  opts: BlockMenuOptions = {},
): BlockMenuActions {
  const { bump } = useDataVersion()
  const { navigateToGraphFocused } = useNavigationContext()
  const history = useHistory()
  const isPinned = useIsPinned(blockId)
  const { protectedBlock = false, kindFixed: surfaceKindFixed = false, onKindChanged, onTagPage = false, editorRef, placement, onPickLanguage, namesFixed = false } = opts
  const isSearchKind = blockKind === 'search'
  const isCodeKind = blockKind === CODE_KIND
  const isTrailKind = blockKind === TRAIL_KIND
  // A tag's heading is its name: it holds no code.
  const isTag = useIsTagBlock(blockId)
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

  // The text as the row holds it now: its pending save goes first, so the
  // kind change lands after it (C3).
  const currentText = useCallback(async (): Promise<string> => {
    const editor = editorRef?.current
    if (editor) {
      flushEdit(editor)
      return serializeEditorDOM(editor)
    }
    return (await localDataService.getBlock(blockId)).content
  }, [blockId, editorRef])

  // Trails (TR1): the children become the stops, and back.
  const makeTrail = useCallback(async () => {
    await turnIntoTrail(blockId)
    onKindChanged?.()
    // The tags it took file it in the Library and tint it: every view asks again.
    bump()
  }, [blockId, bump, onKindChanged])

  const trailToPlain = useCallback(async () => {
    await unmakeTrail(blockId)
    onKindChanged?.()
    bump([`block:${blockId}`])
  }, [blockId, bump, onKindChanged])

  const makeCode = useCallback(async () => {
    await turnIntoCode(blockId, await currentText())
    onKindChanged?.()
    bump([`block:${blockId}`])
  }, [blockId, bump, currentText, onKindChanged])

  const makeText = useCallback(async () => {
    if (!placement) return
    await turnIntoText(blockId, await currentText(), placement)
    onKindChanged?.()
    bump([`block:${blockId}`, `children:${placement.parentId}`])
  }, [blockId, bump, currentText, onKindChanged, placement])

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
    // Every block, a section's anchor included: its link opens its page.
    onCopyLink: () => void navigator.clipboard.writeText(blockUrl(blockId)),
    onShowHistory: history.state === null ? () => void history.openHistory(blockId) : undefined,
    onTurnIntoSearch: !isSearchKind && !isCodeKind && !isTrailKind && !protectedBlock && !kindIsFixed ? turnIntoSearch : undefined,
    onTurnIntoPlain: surfaceKindFixed ? undefined : isSearchKind ? turnIntoPlain : isTrailKind ? () => void trailToPlain() : undefined,
    onTurnIntoTrail: blockKind === null && !protectedBlock && !kindIsFixed && !isTag ? () => void makeTrail() : undefined,
    onTurnIntoFields: promotions.includes(FIELDS_KIND) ? () => turnIntoContainer(FIELDS_KIND) : undefined,
    onTurnIntoTemplate: promotions.includes(TEMPLATE_KIND) ? () => turnIntoContainer(TEMPLATE_KIND) : undefined,
    onTurnIntoCode: blockKind === null && !protectedBlock && !kindIsFixed && !isTag ? () => void makeCode() : undefined,
    onTurnIntoText: isCodeKind && !surfaceKindFixed && placement ? () => void makeText() : undefined,
    onPickLanguage: isCodeKind ? onPickLanguage : undefined,
    otherNamesAllowed:
      !protectedBlock && !ANCHOR_BLOCK_IDS.has(blockId) && !isTag && !kindIsFixed && !namesFixed && !isCodeKind && placement != null,
  }
}

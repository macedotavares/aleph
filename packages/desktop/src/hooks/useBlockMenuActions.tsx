import { useCallback, type RefObject } from 'react'
import {
  ANCHOR_BLOCK_IDS,
  CODE_KIND,
  CONTAINER_KINDS,
  PROPERTIES_BLOCK_ID,
  blockUrl,
  takesLookFacts,
  displayTagName,
  isPublishedId,
  type BlockKind,
  type Placement,
  type StoppedBuild,
} from '@aleph/shared'
import { usePropertyDefinitionTypes } from '../contexts/PropertyDefinitionsContext.js'
import { useDataVersion } from '../contexts/DataVersion.js'
import { useNavigationContext } from '../contexts/NavigationContext.js'
import { useIsPinned } from '../hooks/usePinnedBlocks.js'
import { historyStore } from '../services/history/index.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { materializeSearchAsPlain } from '../services/search-node.js'
import { flushEdit, turnIntoCode, turnIntoText } from '../services/code-block.js'
import { serializeEditorDOM } from '../lib/editor-dom.js'
import { useIsTagBlock } from './useTagColors.js'
import { useTagColorsContext } from '../contexts/TagColorsContext.js'
import { useIsCalendarBlock } from './useIsCalendarBlock.js'
import { useHistory } from '../contexts/HistoryContext.js'
import { graphNodeOf } from './useGraphMembership.js'
import { insideSharedNode } from './useShareState.js'
import { identityAvailable } from '../services/identity-service.js'
import { openShare } from '../lib/sharing-dialogs.js'
import { fileNodeOf } from '../lib/file-nodes.js'
import { openPublish } from '../lib/publish-open.js'
import { publishedCalls, usePublishedState, usePublishingOn } from './usePublished.js'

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
  // Pin or unpin to the sidebar: one of the two, by the block's pin state;
  // neither for a protected block or the Properties anchor.
  onPin?: (() => void | Promise<void>) | undefined
  onUnpin?: (() => void | Promise<void>) | undefined
  /**
   * "Show in graph", read when a list asks: offered only for a block the
   * graph draws (`graphNodeOf`), focusing its node, a tag's block its tag's.
   * A getter, since the palette reads its entries after the row last
   * rendered, once the membership is read.
   */
  showInGraph: () => (() => void) | undefined
  /**
   * "Share…" (docs/plans/shared-node.md, step 9), a getter as `showInGraph`
   * is, since whether the block sits inside a shared node is read after the
   * row rendered. Offered where identity is on, for any node but one inside a
   * shared node, a year, a month, a day, an anchor, a tag, a property and
   * their containers.
   */
  share: () => (() => void) | undefined
  /** The block's aleph://id/<uuid> link to the clipboard (packages/shared/src/url-scheme.ts). */
  onCopyLink?: (() => void) | undefined
  /** The node's page as it was, version by version (H2, docs/plans/history.md). */
  onShowHistory?: (() => void) | undefined
  // "Turn into" a search node, and a search node back into a plain block.
  onTurnIntoSearch?: (() => void | Promise<void>) | undefined
  onTurnIntoPlain?: (() => void | Promise<void>) | undefined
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
  /**
   * The node takes an icon (docs/plans/page-icons-and-covers.md): not a tag,
   * a field, the Calendar's, an image or a video node, a code block or a
   * protected block. The surface opens the emoji panel.
   */
  iconAllowed: boolean
  /** "Build text from #meeting": a row whose building an edit outside Aleph stopped, built again from its tag (backlog #31, D6). One undo step. */
  onBuildText?: (() => void) | undefined
  /** The tag that builds it, as its chip names it. */
  buildTextTag?: string | undefined
  /**
   * Publishing (docs/plans/n4-publish.md, 4.12): "Publish…" on a node that
   * can be published and isn't; "Publish changes…" on a published node whose
   * notes changed since; "Copy public link" and "Unpublish…" on any published
   * node. None while publishing is off.
   */
  onPublish?: (() => void) | undefined
  onPublishChanges?: (() => void) | undefined
  onCopyPublicLink?: (() => void) | undefined
  onUnpublish?: (() => void) | undefined
}

export interface BlockMenuOptions {
  /** Anchors and other protected blocks offer none of this but History and Copy link, which change nothing. */
  protectedBlock?: boolean
  /**
   * The block's kind is not the user's to change here: a calendar day is
   * generated from the calendar, so it cannot become a search node.
   */
  kindFixed?: boolean
  /** Called after a kind change, so the surface can reveal what appeared. */
  onKindChanged?: (() => void) | undefined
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
  /** A row whose building an edit outside Aleph stopped, and the tag that builds it again. */
  buildStopped?: StoppedBuild | undefined
  /** The row's `published` fact: the instance the node is published on, absent on a node that isn't. */
  published?: string | undefined
}

/** The node's public address to the clipboard, or, when no handle of the person's can be found for it, the flow's dialog, which says why. */
async function copyPublicLink(blockId: string, domain: string): Promise<void> {
  const address = await publishedCalls.publicLink(blockId, domain)
  if (address === null) openPublish(blockId, undefined, domain)
  else await navigator.clipboard.writeText(address)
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
  const { protectedBlock = false, kindFixed: surfaceKindFixed = false, onKindChanged, editorRef, placement, onPickLanguage, namesFixed = false, buildStopped, published } = opts
  const isSearchKind = blockKind === 'search'
  const isCodeKind = blockKind === CODE_KIND
  // A tag's heading is its name: it holds no code.
  const isTag = useIsTagBlock(blockId)
  // A container (Fields, Template, Options) is identified by its kind, so
  // turning one into a search node would erase a tag's schema, its template
  // or a property's options in one click. A definition is written as a
  // synthesised heading that has no room for a kind at all. Neither is
  // offered the conversion; the main process refuses it as well.
  const definitionTypes = usePropertyDefinitionTypes()
  // A year, month or day of the calendar keeps no kind (the main process
  // refuses one), so it is offered none.
  const calendar = useIsCalendarBlock(blockId)
  const isCalendar = calendar === true
  const kindIsFixed =
    surfaceKindFixed ||
    isCalendar ||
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
    bump()
  }, [blockId, bump, onKindChanged])

  // The results become reference children, so a search turned plain keeps
  // what it found — on every surface, since that is about the block.
  const turnIntoPlain = useCallback(async () => {
    await materializeSearchAsPlain(blockId)
    onKindChanged?.()
    // Its rows were a search's: its own list mounts in the commit.
    bump([`children:${blockId}`])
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

  const makeCode = useCallback(async () => {
    await turnIntoCode(blockId, await currentText())
    onKindChanged?.()
    bump()
  }, [blockId, bump, currentText, onKindChanged])

  const makeText = useCallback(async () => {
    if (!placement) return
    await turnIntoText(blockId, await currentText(), placement)
    onKindChanged?.()
    bump()
  }, [blockId, bump, currentText, onKindChanged, placement])

  const canPin = !protectedBlock && blockId !== PROPERTIES_BLOCK_ID
  // A node that can be published (4.4): no anchor, tag, field's definition or container. The main process
  // refuses the rest as well, a node in the Trash among them. A published node keeps its entries whatever it became.
  const publishingOn = usePublishingOn()
  const publishedState = usePublishedState(blockId, published)
  // Someone else's shared node is its owner's to publish, and a row of a shared node goes with the node.
  const sharedAs = windowSharedNodes().detailsOf(blockId)
  const publishable =
    publishingOn &&
    sharedAs?.owner === sharedAs?.you &&
    !insideSharedNode(blockId) &&
    !protectedBlock &&
    !ANCHOR_BLOCK_IDS.has(blockId) &&
    !isTag &&
    !(definitionTypes?.has(blockId) ?? false) &&
    !(blockKind !== null && CONTAINER_KINDS.includes(blockKind as BlockKind)) &&
    isPublishedId(blockId)
  // A day can't be shared, and not known yet counts as one: the answer is read as the row mounts.
  const shareable =
    identityAvailable() &&
    !protectedBlock &&
    !ANCHOR_BLOCK_IDS.has(blockId) &&
    calendar === false &&
    !isTag &&
    !(definitionTypes?.has(blockId) ?? false) &&
    !CONTAINER_KINDS.includes(blockKind as BlockKind) &&
    !insideSharedNode(blockId)
  // One way to make a node public (docs/plans/network.md, rule 1): Share… wherever it is offered. The entries of N4
  // stay on a day, and on a node that was published before it was shared.
  const byShare = shareable && (sharedAs !== undefined || published === undefined)
  const marked = publishingOn && !byShare && published !== undefined ? published : null
  // The tag that builds a stopped row again, by the name its chip shows.
  const buildTextTag = useTagColorsContext().byId.get(buildStopped?.tag ?? '')

  return {
    onPin: canPin && !isPinned
      ? async () => {
          await localDataService.pinBlock(blockId)
          bump()
        }
      : undefined,
    onUnpin: canPin && isPinned
      ? async () => {
          await localDataService.unpinBlock(blockId)
          bump()
        }
      : undefined,
    showInGraph: () => {
      if (protectedBlock) return undefined
      const node = graphNodeOf(blockId)
      if (node === null) return undefined
      return () => { navigateToGraphFocused(node ?? blockId) }
    },
    share: () => (shareable ? () => { openShare(blockId) } : undefined),
    // Every block, a section's anchor included: its link opens its page.
    onCopyLink: () => void navigator.clipboard.writeText(blockUrl(blockId)),
    onShowHistory: history.state === null ? () => void history.openHistory(blockId) : undefined,
    onTurnIntoSearch: !isSearchKind && !isCodeKind && !protectedBlock && !kindIsFixed ? turnIntoSearch : undefined,
    onTurnIntoPlain: surfaceKindFixed ? undefined : isSearchKind ? turnIntoPlain : undefined,
    onTurnIntoCode: blockKind === null && !protectedBlock && !kindIsFixed && !isTag ? () => void makeCode() : undefined,
    onTurnIntoText: isCodeKind && !surfaceKindFixed && placement ? () => void makeText() : undefined,
    onPickLanguage: isCodeKind ? onPickLanguage : undefined,
    onBuildText: buildTextTag === undefined ? undefined : () => void localDataService.setRowBuilding(blockId, true, null),
    buildTextTag: buildTextTag === undefined ? undefined : displayTagName(buildTextTag),
    onPublish: publishable && !byShare && published === undefined ? () => { openPublish(blockId) } : undefined,
    onPublishChanges: marked !== null && publishedState === 'changed' ? () => { openPublish(blockId, undefined, marked) } : undefined,
    onCopyPublicLink: marked !== null ? () => void copyPublicLink(blockId, marked) : undefined,
    onUnpublish: marked !== null ? () => { openPublish(blockId, 'unpublish', marked) } : undefined,
    otherNamesAllowed:
      !protectedBlock && !ANCHOR_BLOCK_IDS.has(blockId) && !isTag && !kindIsFixed && !namesFixed && !isCodeKind && placement != null,
    iconAllowed:
      !protectedBlock &&
      !isCodeKind &&
      takesLookFacts({ id: blockId, tag: isTag, definition: definitionTypes?.has(blockId) ?? false, file: fileNodeOf(blockId)?.path ?? null }),
  }
}

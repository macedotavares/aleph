import { HiddenRows, RowList } from '../contexts/RowsModelContext.js'
import { InverseRelationsSection } from './InverseRelationsSection.js'
import { firstActive } from '../lib/near-rows.js'
import { useShownCheck } from '../lib/shown-check.js'
import { linkTagsSnapshot, subscribeLinkTags, useHeldLinkTags } from '../lib/link-tags.js'
import { samePlaces } from '../lib/keep-rows.js'
import { RANK } from '../lib/visible-rows.js'
import { definitionRows, useOwnRowsArrive } from '../lib/definition-rows.js'
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import type { BlockKind, Placement , BoundFieldRow } from '@aleph/shared'
import { previewSiteOf, previewsAuto, hasFigure, isImageFileName, isRestingView, LIST_FIRST_WINDOW, isSchemaContainerKind, ANCHOR_BLOCK_IDS, LIBRARY_BLOCK_ID, FAVORITES_BLOCK_ID, DAYS_BLOCK_ID, ROOT_BLOCK_ID, TAGS_BLOCK_ID, PROPERTIES_BLOCK_ID, CODE_KIND, QUOTE_KIND, FIELDS_KIND, TEMPLATE_KIND, OPTIONS_KIND, generateKeyBetween, newBlockId, canonicalTagName, displayTagName, noterPage, indentEdit, outdentEdit, splitEdit, childEdit, swapEdit, swapNeighbours, removeEdit, linesEdit, pastedOrigins, tickEdit, mergeEdit, listKey, configRowOf, configMoveRefused, configSplitEdit, configSplitRefused, slotEdit, type KeyEdit, type Split, type NoterPlace, type TaskState } from '@aleph/shared'
import { QuoteBlockTools } from './QuoteBlockTools.js'
import { useRowsClipboard } from '../hooks/useRowsClipboard.js'
import { CLONE_WARNING_HOLD_MS } from '../lib/motion.js'
import { listingRow, sidebarRow } from '../lib/decoration.js'
import { BlockPropertiesSection } from './BlockPropertiesSection.js'
import { SearchSetupPanel } from './SearchSetupPanel.js'
import type { BlockWithPlacement, KeptPageRef, SearchQuery } from '@aleph/shared'
import { useBlockEditor } from '../hooks/useBlockEditor.js'
import { useChildren } from '../hooks/useChildren.js'
import { ListFilterContext, useListFilter } from '../contexts/ListFilterContext.js'
import { originWords } from '@aleph/shared'
import { Icon } from './Icon.js'
import { useSearchResults } from '../hooks/useSearchResults.js'
import { useInheritedTagFieldsLoaded } from '../hooks/useTagExtends.js'
import { useSearchQuery } from '../hooks/useSearchQuery.js'
import { useBlock } from '../hooks/useBlock.js'
import { useLinkRowCloneOf } from '../hooks/useLinkRowCloneOf.js'
import { useBlockProperties } from '../hooks/useBlockProperties.js'
import { useTags } from '../hooks/useTags.js'
import { useSearchBlocks } from '../hooks/useSearchBlocks.js'
import { useIsCalendarBlock } from '../hooks/useIsCalendarBlock.js'
import { useNoteSlot } from '../hooks/useBlockNote.js'
import { useDataVersion, useTopicVersion, type ViewAhead } from '../contexts/DataVersion.js'
import { editAtKey } from '../services/outline-edit.js'
import { wrapperFor } from '../lib/clone-wrapper.js'
import { madeUnderKnown } from '../lib/child-tags.js'
import { normalizeNote } from '@aleph/org'
import { useAttachFiles } from '../hooks/useAttachFiles.js'
import { ReadOnlyRows, useOutlinerContext } from '../contexts/OutlinerContext.js'
import { isDrawnTemplate, tagSlotKind, withTagSlots } from '../lib/tag-slots.js'
import { useAddTagSlotRow } from '../hooks/useAddTagSlotRow.js'
import { AddBlockRow } from './AddBlockRow.js'
import { ShowMoreRows } from './ShowMoreRows.js'
import { useBlockCollapse } from '../hooks/useBlockCollapse.js'
import { useCollapseContext, useCollapsedKeys } from '../contexts/CollapseContext.js'
import { useLinkClickHoist } from '../hooks/useLinkClickHoist.js'
import { useOpenElsewhere } from '../hooks/useOpenElsewhere.js'
import { useAutoLinkClick } from '../hooks/useAutoLinkClick.js'
import { useMentionTagPopups } from '../hooks/useMentionTagPopups.js'
import { usePortalContext } from '../contexts/PortalContext.js'
import { useExpansionDepth, MAX_EXPANSION_DEPTH } from '../contexts/ExpansionDepthContext.js'
import { useReferencesContext } from '../contexts/ReferencesContext.js'
import { ReferencesSection } from './ReferencesSection.js'
import { useBlockDecoration } from '../hooks/useBlockDecoration.js'

import { useDeleteRendering } from '../hooks/useDeleteRendering.js'
import { materializeSearchAsPlain } from '../services/search-node.js'
import { BindingRequiredWord } from './BindingRequiredWord.js'
import { PropertySettingsRows } from './PropertySettingsRows.js'
import { TagSettingsRows } from './TagSettingsRows.js'
import { InheritedFieldRows } from './InheritedFieldRows.js'
import { useIsTagBlock, useTagColors } from '../hooks/useTagColors.js'
import { useTagWave } from '../hooks/useTagWave.js'
import { blendTagTints, tagTintVar } from '../lib/tag-tint.js'
import { PortalView } from './PortalView.js'
import { seenPathFrom, useNavigationContext } from '../contexts/NavigationContext.js'
import { rowKeyFor } from '../lib/row-key.js'
import type { RowContext, RowGestures } from '../lib/row-gestures.js'
import { selectedPlacementRows, selectedTagTargets } from '../lib/selected-tag-targets.js'
import { commitTagName } from '../services/tag-names.js'
import { canMergeAway } from '../services/merge-guard.js'
import { hideLeavingRow } from '../lib/leaving-row.js'
import { holdEnterTyping } from '../lib/enter-hold.js'
import { useRequiredFieldPrompt } from '../hooks/useRequiredFieldPrompt.js'
import { localDataService, rawLocalDataService } from '../services/local-data-service.js'
import { historyStore, recordMovePlacement, recordDeleteRendering, recordRemoveEmptyRow, recordDissolveLibraryNode, recordSetTaskState, recordConvertToClone, recordSetBlockNote, recordReifyPlacementToWrapper, recordPromoteAdhocKey, flushTextEdit, attachToTextEdit } from '../services/history/index.js'
import { ensureTrailingTextNode, getCursorOffsetWithin, isWebPill, measureSoleLinkRoom, removeAtomFromEditor, removeFileChipFromEditor, selectAllContents, setCursorAt, setCursorAtEnd, setCursorBesideChip, serializeEditorDOM, setEditorContent, renderEditorHtml } from '../lib/editor-dom.js'
import { isRowHeld, SETTLE_BLUR_EVENT } from '../lib/row-hold.js'
import { historyInView } from '../contexts/HistoryContext.js'
import { ringRowBell } from '../lib/row-bell.js'
import { recordMorphOrigin } from '../lib/hoist-morph.js'
import { asWebAddress, blockTitleText, contentToVisibleText, hasLinks, joinContent, normalizeAutoLinkUrl, parseSoleFileLink, parseSoleLink, reifiedPillContent, removeAttachmentLink, rowPreviewItems, textToContent, untitledLabel, withFileNodes, fileLinksIn } from '../lib/render-links.js'
import { maybeCollapseWrapper } from '../lib/wrapper-collapse.js'
import { chipPageId } from '../lib/file-nodes.js'
import { typeHeldKeysInto } from '../lib/held-keys.js'
import { useAutoRenamePills } from '../hooks/useAutoRenamePills.js'
import { usePillModeEditor } from '../hooks/usePillModeEditor.js'
import { ActionAutocomplete, FieldCandidateAutocomplete, MentionAutocomplete, SelectionMentionAutocomplete, TagAutocomplete } from './AutocompletePopups.js'
import { entryKey, useFieldNamePicker, type FieldChoice } from '../hooks/useFieldNamePicker.js'
import { BlockBulletSmart } from './BlockBulletSmart.js'
import { blockTimesTitle } from '../lib/block-times.js'
import { bulletTitle, usePlaceLine } from '../lib/place-lines.js'
import { useSpellcheck } from '../lib/spellcheck.js'
import { bulletGlyphFor } from '../lib/bullet-glyph.js'
import { usePropertyDefinitionMode, usePropertyDefinitionTypes } from '../contexts/PropertyDefinitionsContext.js'
import { BlockRowShell } from './BlockRowShell.js'
import { RowDetails } from './RowDetails.js'
import { EntryPath } from './Crumbs.js'
import { BlockNote } from './BlockNote.js'
import { AttachmentPreviews } from './AttachmentPreviews.js'
import { AttachmentLightbox } from './AttachmentLightbox.js'
import { beginChipRename, type ChipRenameResult } from '../lib/chip-rename.js'
import { useChipSelection } from '../hooks/useChipSelection.js'
import { PILL_ENTER, PillWidget } from './PillWidget.js'
import { BlockTitleText } from './BlockTitleText.js'
import { BlockReferenceBadge } from './BlockReferenceBadge.js'
import type { MenuExtra } from './BlockContextMenu.js'
import { BlockMenu } from './BlockMenu.js'
import { BlockTagInput } from './BlockTagInput.js'
import { TaskCheckbox } from './TaskCheckbox.js'
import { TagChip } from './TagChip.js'
import { useTaskActions } from '../hooks/useTaskActions.js'
import { countTasks } from '../lib/task.js'
import { moveIntoSortedList } from '../lib/sort-off.js'
import { entryRowKeys, viewEntries } from '../lib/view-rows.js'
import { GroupHead } from './GroupHead.js'
import { ViewChip } from './ViewChip.js'
import { KeepPage, soleWebLink } from './WebEmbed.js'
import { LinkToolbar } from './LinkToolbar.js'
import { previewsNow } from '../lib/preview-sites.js'
import { LinkLabelEditor } from './LinkLabelEditor.js'
import { useEditLinkLabel } from '../hooks/useEditLinkLabel.js'
import { forgetLinkPreview, keptPagesOf, openUrl } from '../lib/ipc.js'
import { showToast } from '../lib/toast.js'
import { useIsPinned } from '../hooks/usePinnedBlocks.js'
import { useSelectionContext } from '../contexts/SelectionContext.js'
import { useCodeBlock } from '../hooks/useCodeBlock.js'
import { CodeBlockTools } from './CodeBlockTools.js'
import { codeFromPrefix, unmakeEmptyCode } from '../services/code-block.js'
import { catalogAction } from '../lib/action-catalog.js'
import { readActions } from '../lib/action-registry.js'
import { eventMatches } from '../lib/keymap.js'

/** The key a tag's Fields list's + row takes the caret under: a field's pick sends it there. */
const addFieldKey = (fieldsBlockId: string): string => `stop:add:${fieldsBlockId}`

// Every anchor: none is ever merged away, deleted or turned into something else.
const PROTECTED_IDS = ANCHOR_BLOCK_IDS

/**
 * Whether two rows' editors stand on two sides of a field's settings: one
 * among the rows drawn under its Values setting (`.settings-row-children`,
 * `lib/definition-rows.ts`) and the other not, or under another's. A merge
 * between them would join a field's name, or its other rows, with its own
 * rows: it rings.
 */
function acrossSettings(a: Element | null, b: Element | null): boolean {
  return (a?.closest('.settings-row-children') ?? null) !== (b?.closest('.settings-row-children') ?? null)
}

// The children of a row whose surface shows none, one array for every render.
const NO_ROWS: never[] = []
const NO_KEYS: readonly string[] = []

/** Notified by nothing: a row its list's read brought reads no counts of its own. */
const COUNTS_IDLE_TOPIC = 'counts-idle'

// Refcount of OutlineItem mounts per placement.id. Used by the
// portal-cleanup effect below to distinguish a real unmount of the
// last copy (where we want to close the portal under this host) from
// a transient unmount that React's StrictMode dev double-invoke
// reverses, AND from a listing copy unmounting (e.g. the
// references panel renders the same placement as a reference entry —
// when that copy unmounts on popover dismiss, the original outliner
// copy is still mounted and hosts the open portal).
const portalHostMountCount = new Map<string, number>()

interface OutlineItemProps {
  /**
   * The rendering this row shows.
   *
   * `placement` is nullable because a property VALUE has none — value blocks
   * are orphan by design. An outline row always has one, and
   * `BlockWithPlacement` is assignable here unchanged, so every existing
   * caller is unaffected. The nullability is what makes the compiler point
   * at each place that assumed a placement exists.
   */
  item: Omit<BlockWithPlacement, 'placement'> & { placement: Placement | null }
  parentBlockId: string
  // Parent's placement id — used to collapse a sole-link wrapper parent back
  // into a placement of its canonical when this child's removal leaves the
  // parent empty. Null at hoist roots and for OutlineItem renderings whose
  // parent is a non-collapsible host (search results, references panel, etc.)
  parentPlacementId?: string | null | undefined
  // Parent's parent blockId — where this block moves to on Shift+Tab.
  grandparentBlockId: string | null
  siblings: BlockWithPlacement[]
  selfIndex: number
  /**
   * In a list with a view (V1, docs/plans/views.md), the row shown above
   * this one in its group, which Tab indents under; null at a group's top.
   * Undefined in a list in your order, where it is `siblings[selfIndex - 1]`.
   */
  viewPrev?: BlockWithPlacement | null | undefined
  /**
   * The rows drawn beside it, in order, when some of `siblings` are drawn
   * elsewhere or hidden: a field's own rows under its Values setting
   * (`lib/definition-rows.ts`). A move steps over the others. Undefined:
   * `siblings`.
   */
  drawnSiblings?: BlockWithPlacement[] | undefined
  // ancestorIds: all block IDs from the current hoisted root down to (and including)
  // this block's parent. Passed through the tree so hoisting captures the full path.
  ancestorIds: string[]
  onHoist: (blockId: string, ancestorIds: string[], fullPath?: string[]) => void
  parentIsCalendarBlock?: boolean
  // Override the key under which collapse state is stored for this row.
  // Used for cycle occurrences (`cycle:<path>`) so each rendering of the
  // same block down a cyclic path keeps its own expanded/collapsed state
  // and defaults to collapsed. Defaults to the bare blockId.
  collapseKey?: string | undefined
  // Strip the row's motion `layoutId` and its text's hoist morph.
  // Set when the same placement is rendered both in the main outliner and
  // here — references-panel entries and search-node results — so motion
  // doesn't see two simultaneously-mounted shared layoutIds and visually
  // teleport the original row into the listing.
  disableMorph?: boolean | undefined
  // Extra content appended at the end of the row's `below` slot. Used by
  // the portal view to show an "add a child" affordance even when the row
  // would otherwise have nothing under it. Forces `below` to render.
  belowSlotAppend?: ReactNode | undefined
  // Extra content appended at the end of the row's inline rowExtras slot,
  // after the reference badge, tags, and selection autocompletes. Used by
  // the unlinked-mentions list to render the "Link this" button inline so
  // it lines up with the row instead of overlapping the reference badge.
  // Accepts a function so a surface can gate its own content on editor
  // state only the row has — a saved-value popup has to stand down while the
  // mention list is up, and that flag lives in here.
  rowExtrasAppend?: ReactNode | ((row: RowContext) => ReactNode) | undefined
  // Informational rendering — the row appears as an entry inside another
  // panel (references list, search results in a panel, etc.) rather than
  // as a first-class outliner placement. Suppresses portal + references
  // inline expansion so a placement that's already hosting one of those
  // doesn't duplicate (or recursively render) the panel inside its own
  // listing copy.
  // Decoration overrides — applied on top of the per-role default
  // computed by `useBlockDecoration`. Phase A: type only, no consumer
  // reads it yet. Phase B: OutlineItem internally translates legacy
  // props (`disableMorph`) into this shape and merges callers' explicit
  // overrides last.
  /**
   * Kind of the block this row sits under. Only the parent knows it, and a
   * property definition cloned into a tag's `Fields` container needs it to
   * be recognised as a definition and keep its editors.
   */
  parentKind?: BlockKind | null | undefined
  /**
   * Set when this row IS a property value. The pair identifies the row the
   * way `BlockRowShell` already expects, and stands in for the placement a
   * value does not have.
   */
  propertyValueId?: string | undefined
  propertyId?: string | undefined
  /** The block whose field a value row is in: left out of its @ menu, as the row itself is. */
  fieldHolderId?: string | undefined
  /**
   * The tag whose subtree this row sits in, when it sits in one. Only an
   * ancestor knows it, and a binding inside a `Fields` container needs it:
   * `required` is per-(tag, property), so the word has no meaning without
   * the tag.
   */
  tagContext?: string | null | undefined
  decorationOverrides?: Partial<import('../lib/decoration.js').Decoration> | undefined
  /**
   * Gestures this surface owns, replacing the tree-structural defaults.
   *
   * A property value is why this exists. Anything left unset keeps the tree
   * behaviour — which on a placement-less row is already a guarded no-op.
   * See `lib/row-gestures.ts`.
   */
  rowGestures?: RowGestures | undefined
  // Force this rendering to display as a non-editable clone pill (with
  // the diamond bullet), regardless of the block's actual rendering
  // count. Use for surfaces that mirror a canonical block but where
  // editing the canonical content would be the wrong gesture in
  // context — e.g. property-table key cells that show the property
  // def. Pair with `onDetachOverride` to define what "remove this
  // rendering" means here. Pair it with `listingRow()` overrides: the
  // pill visual is forced, the capabilities still have to be stated.
  asClonePill?: boolean
  // When `asClonePill` is true, this fires from the pill's Backspace/
  // Delete-on-selected gesture instead of the default placement-
  // detach path. Required when `asClonePill` is set.
  onDetachOverride?: () => void
  /**
   * Entries the rendering surface adds to this row's right-click menu, for
   * what only that surface knows — a block's property pane offers "Add to
   * #tag fields" on a property, since it knows the block's tags.
   */
  menuExtras?: MenuExtra[] | undefined
}

/** The row menu's entries on a pin itself: all but Delete, which Unpin stands for. */
const offersOnAPin = (id: string): boolean => id !== 'delete'

/**
 * A sidebar row's name (R4): one line, cut with an ellipsis, a press on it
 * opening the node. It stands in the row's content cell, as a view's group
 * head does, so the row keeps its bullet, its menu and its rows.
 */
function SidebarName({ label, onOpen }: { label: string; onOpen: (e: ReactMouseEvent) => void }) {
  const shown = label.trim() || 'Untitled'
  return (
    <button type="button" className="sidebar-row-name" title={shown} onClick={onOpen}>
      {shown}
    </button>
  )
}

/** What a search node's result row takes away: it is not a tree position. */
const SEARCH_RESULT = { structural: false } as const

/** Two notes as one, when a merge keeps one block of two (O6). */
/**
 * Add tag's own keys, Cmd+Shift+T (your answer, 2026-10-16): the row menu's
 * Add tag, as the palette runs it, so the keys reach only a row that offers
 * it. Keys the person gave it instead run it from `useCustomShortcuts`,
 * which then keeps these from doing anything.
 */
function runAddTagKeys(e: React.KeyboardEvent): boolean {
  const keys = catalogAction('row.add-tag')?.keys
  if (keys === undefined || !eventMatches(keys, e.nativeEvent)) return false
  const addTag = readActions(['Row']).find((a) => a.id === 'row.add-tag')
  if (addTag === undefined) return false
  e.preventDefault()
  addTag.run()
  return true
}

function joinNotes(a: string, b: string): string {
  return a !== '' && b !== '' ? `${a}\n\n${b}` : a || b
}

/**
 * A move into a list a view orders, read ahead (`viewAhead`), as the edit
 * its key makes, that list landed as the main process read it. Null when
 * nothing was read ahead, or the row has moved since.
 */
function viewMove(ahead: ViewAhead | undefined, placement: Placement): (KeyEdit & { overrides: Map<string, readonly BlockWithPlacement[]> }) | null {
  if (ahead === undefined || ahead.op.from.parentId !== placement.parentId || ahead.op.from.position !== placement.position) return null
  return { edit: { ops: [ahead.op] }, lists: new Map(), overrides: new Map([[listKey(ahead.op.to.parentId), ahead.rows]]) }
}

function OutlineItemRow({
  item,
  parentBlockId,
  parentPlacementId = null,
  grandparentBlockId,
  siblings,
  selfIndex,
  viewPrev,
  drawnSiblings,
  ancestorIds,
  onHoist,
  parentIsCalendarBlock,
  collapseKey,
  disableMorph,
  belowSlotAppend,
  rowExtrasAppend,
  parentKind,
  propertyValueId,
  fieldHolderId,
  propertyId,
  tagContext,
  decorationOverrides,
  rowGestures,
  asClonePill,
  onDetachOverride,
  menuExtras,
}: OutlineItemProps) {
  // Decoration — single source of truth for what affordances this row
  // exposes. Computed from the block's role + caller overrides. The
  // legacy props (`disableMorph`, `decorationOverrides`)
  // are merged here; downstream rendering reads from `decoration`
  // rather than the legacy props directly.
  const { role, decoration: roleDecoration } = useBlockDecoration({
    block: item.block,
    placement: item.placement,
    ancestorIds,
    parentKind,
  })
  const { readOnly, sidebar } = useOutlinerContext()
  const shapedDecoration = (() => {
    let d = roleDecoration
    if (disableMorph) d = { ...d, motion: false }
    // A field's name inside a tag's Fields is the tag's column heading: the
    // count beside it, the definition's own bindings, says nothing there.
    if (parentKind === FIELDS_KIND) d = { ...d, referenceCount: false }
    if (decorationOverrides) d = { ...d, ...decorationOverrides }
    // The sidebar's lists (R4): every row in their dress, whatever its
    // surface said; its name, a press that opens the node, comes below.
    if (sidebar) d = { ...d, ...sidebarRow() }
    // A read-only outline (the Trash): every row as a listing's, with no
    // editors, no hoist, no drag.
    if (readOnly) d = { ...d, ...listingRow({ editors: false }), hoistable: false }
    // A Library node nothing uses (O7): no place outside the Library,
    // nothing naming it, tagged or not (2026-11-14). The text stays at full
    // strength; the chip says why it is worth a decision.
    if (item.orphan === true) {
      d = {
        ...d,
        trailingChips: [
          ...d.trailingChips,
          <span
            key="orphan"
            className="library-orphan-chip chip chip--muted row-inline-chip"
            title="Nothing links to this node, and it appears nowhere outside the Library."
          >
            Orphan
          </span>,
        ],
      }
    }
    return d
  })()
  // The Library files itself (O7): a row at its top level takes no
  // siblings and doesn't leave by keyboard. Enter, a merge, Tab and
  // Shift+Tab do nothing there; hoist the node to add under it.
  const atLibraryTop = parentBlockId === LIBRARY_BLOCK_ID
  // This row shows the block through its Library entry: at the Library's top
  // level, or as a search result or reference that picked that placement.
  // Deleting it deletes the node.
  const isLibraryEntry = item.placement?.parentId === LIBRARY_BLOCK_ID
  // This row's identity. Every rendering of a block needs one, and it is
  // NOT the block id — the same block renders many times. `OutlineItem`
  // used to spell this `rowKey` in 45 places, which is what
  // tied it to placements and kept a property value (which has none) from
  // rendering through it. See `lib/row-key.ts`.
  const rowKey = rowKeyFor({ placementId: item.placement?.id, propertyValueId })!

  // A tag block names the subtree below it, so its children and everything
  // under them can tell which tag they configure.
  const isTagBlock = item.placement?.parentId === TAGS_BLOCK_ID
  const childTagContext = isTagBlock ? item.block.content : (tagContext ?? null)
  // The block is a named, live tag: a fact about the block, where
  // `isTagBlock` is about this placement. It gives a tag drawn in a
  // references panel or a portal the tag glyph and its Colour row too, and
  // it leaves out a blank row under Tags, which has no colour to set yet
  // (docs/plans/tag-colours.md).
  const isLiveTag = useIsTagBlock(item.block.id)

  // Subscribe to the canonical block's content directly so a clone-pill
  // row stays in sync with edits made via OTHER clone rows (or edits
  // made by anyone else). `useChildren` only refetches on
  // `children:<parent>` bumps, so a sibling-clone-elsewhere editing the
  // canonical bumps `block:X` but never re-triggers this row's children
  // fetch — without this subscription the pill label would stay stale
  // until the parent's children list happens to refetch for some other
  // reason. The cost is one extra `getBlock` per row on bumps; cheap.
  // Early, because the task state below reads it too (O8).
  // A row its list brought reads nothing: the list's copy is current, as
  // the landing reads the list again when the block changes (EA6).
  const { block: liveBlock } = useBlock(item.block.id, item.facts === undefined)
  // In the sidebar (R4) the row's name is a press that opens the node, as
  // a bullet's does, with Cmd in a new tab and Shift in the side pane; the
  // name reads as the node's title does: a day its date, a tag its name.
  const openElsewhereFromName = useOpenElsewhere()
  const openFromName = useCallback((e: ReactMouseEvent) => {
    if (openElsewhereFromName(item.block.id, e, ancestorIds)) return
    onHoist(item.block.id, ancestorIds)
  }, [openElsewhereFromName, item.block.id, ancestorIds, onHoist])
  const decoration = shapedDecoration.sidebar === true
    ? {
        ...shapedDecoration,
        contentCell: (
          <SidebarName
            label={
              shapedDecoration.contentLabel ??
              (isLiveTag ? displayTagName(liveBlock?.content ?? item.block.content) : blockTitleText(liveBlock ?? item.block))
            }
            onOpen={openFromName}
          />
        ),
      }
    : shapedDecoration
  // The row's text when its editor took focus, held while it has it: a web
  // embed reads the text as of the row's last commit, so nothing shows or
  // is read while a link is typed (your answer, 2026-10-16).
  const [editingFrom, setEditingFrom] = useState<string | null>(null)
  // A code block (C3, docs/plans/code-and-type.md): its kind, header and
  // code from one source, the live block once it has loaded, else the
  // row's list. Taken from both, the kind could flip before the text did,
  // and the editor took the old text as code.
  const codeSource = liveBlock ?? item.block
  const isCodeKind = codeSource.kind === CODE_KIND
  // A quote block (MD2, docs/plans/media-figures.md): a clipping from a PDF
  // with its page mark, or a quote made by hand; the plain editor either way.
  const isQuoteKind = codeSource.kind === QUOTE_KIND
  // Spellcheck in what you write (Settings › Appearance, lib/spellcheck.ts); never on code.
  const spellcheck = useSpellcheck()
  const codeHeader = codeSource.codeHeader ?? null
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false)

  // A task's checkbox (O8). Content only, and only where the row has a
  // placement: a tag block and a container (`Fields`, `Template`, `Options`)
  // are schema, and a value cell's block has no heading for the keyword.
  const taskable = decoration.task && item.placement !== null && (item.block.kind ?? null) === null && !isTagBlock
  const liveLoaded = liveBlock !== undefined && liveBlock !== null
  // A gesture this row makes at its key, from the lists the window shows
  // (P4, docs/plans/p4-instant-row-move.md): a row of the outline. A tag's
  // row on the Tags page, the rows of a tag's subtree there, and Properties'
  // definitions keep the main process's way (your answer of 2026-10-26).
  const atKeyRow =
    !readOnly &&
    !isTagBlock &&
    tagContext == null &&
    parentKind == null &&
    parentBlockId !== PROPERTIES_BLOCK_ID &&
    !ancestorIds.includes(PROPERTIES_BLOCK_ID) &&
    !ancestorIds.includes(TAGS_BLOCK_ID)
  // A configuration row (backlog, Performance, filed 2026-10-26): a tag's
  // row on the Tags page, a definition, a tag's Fields or Template and the
  // rows directly in them. Its Tab and Shift+Tab ring at the key where the
  // main process refuses them, and its Enter makes an empty row at the key
  // where the window holds all it needs (`@aleph/shared`'s outline-edits.ts).
  const parentIsTag = useIsTagBlock(parentBlockId ?? '')
  const grandparentIsTag = useIsTagBlock(grandparentBlockId ?? '')
  const configRow = readOnly ? null : configRowOf(item, { parentKind: parentKind ?? null, parentIsTag, grandparentIsTag })
  const taskState = taskable ? ((liveLoaded ? liveBlock.task : item.block.task) ?? null) : null
  // A tick at the key (P4), from the row its list brought: its box and its
  // parents' counts paint now, and a tag's mapped fields come with the
  // answer. A task a tick moves on (it repeats) goes the main process's way.
  const tickAtKey = useCallback((next: TaskState | null) => {
    const placement = item.placement
    // A tag's row placed in the outline is schema, which takes no box: the
    // main process refuses it.
    if (!atKeyRow || placement === null || liveLoaded || isLiveTag) return false
    const made = tickEdit({ ...item, placement }, next, Date.now())
    return made !== null && editAtKey({ label: 'setTaskState', ...made, primaryBlockId: item.block.id })
  }, [item, atKeyRow, liveLoaded, isLiveTag])
  const taskActions = useTaskActions(item.block.id, taskState, taskable, tickAtKey)
  const unboxTask = taskActions.unbox

  // A property definition opens into its settings rows, which are drawn from
  // the block itself — so the role has to be known before the collapse key
  // and the disclosure state, both of which depend on it.
  const isPropertyDefinition = role.role === 'property-definition'
  const hasDefinitionRows = isPropertyDefinition && decoration.editors
  // A tag opens into its Colour row the same way.
  const hasSettingsRows = hasDefinitionRows || (isLiveTag && decoration.editors)

  // Collapse state is keyed per placement, not per block — clones each keep
  // their own expanded/collapsed state so toggling one occurrence doesn't
  // ripple to the others. Cycle renderings override with a `cycle:…` key
  // (defaults to collapsed) to bound recursion; explicit overrides win.
  //
  // A definition takes a `propdef:` key so it starts collapsed: a tag's
  // fields should read as a list of names until you ask about one. A tag
  // keeps the plain key, so naming a blank row under Tags pops nothing open.
  const effectiveCollapseKey =
    collapseKey ?? (hasDefinitionRows ? `propdef:${rowKey}` : rowKey)
  const { collapsed: storedCollapsed } = useBlockCollapse(effectiveCollapseKey)
  // A day in the continuous calendar (VZ2) is always open: its rows are the day.
  const stateCollapsed = decoration.dayHeading === true ? false : storedCollapsed
  // A definition with no name yet is one the user just created: it opens
  // onto its settings, so a new property shows at once what can be set.
  // Once it has a name it reads as a name, collapsed, like every other.
  const isUnnamedDefinition = hasDefinitionRows && item.block.content.trim() === ''
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null)
  // The row the menu was opened on, so `move to…` can open its picker under
  // it once the menu has closed.
  const menuRowRef = useRef<HTMLElement | null>(null)
  // The link pill the menu was opened on, if any, for "Edit label".
  const [menuPill, setMenuPill] = useState<HTMLElement | null>(null)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  // True when the input was opened by typing `#` on a pill-only row: it then
  // renders inline after the pill and reads as the `#query` the user typed,
  // the same as a first tag typed into text. The menu's "Add tag" keeps the
  // boxed field beside the tags.
  const [tagInputInline, setTagInputInline] = useState(false)
  // When the user opens the context menu on a row that is part of an active
  // marquee selection of >1 placement rows, capture those block IDs at
  // menu-open time so the "Add tag to N blocks" submit applies to the
  // selection even if it shifts before they hit Enter.
  const [tagInputTargetIds, setTagInputTargetIds] = useState<string[] | null>(null)
  const { selectedIds, actionsRef: selectionActionsRef } = useSelectionContext()
  // divRef is created here so merge handlers can reference it before useBlockEditor is called.
  const divRef = useRef<HTMLDivElement>(null)
  /** The pill a row resting as one draws in place of its editor: where a hoist's title flies from. */
  const pillSlotRef = useRef<HTMLDivElement>(null)
  /** The row's bell: from its editor, or from its pill when it rests as one (a pill row draws no editor). */
  const ringBell = useCallback(() => ringRowBell(divRef.current ?? pillSlotRef.current), [])

  const { tags, tagsLoaded, addTag, removeTag } = useTags(item.block.id, item.tags)
  // A tag that lands sweeps its colour over the row's text (D41): the
  // editor, or the pill widget when the row rests as a pill and the editor
  // div is the hidden stand-in.
  useTagWave(item.block.id, () => {
    const editor = divRef.current
    if (!editor) return null
    if (editor.offsetParent !== null) return editor
    return editor.closest('.block-title-cell')?.querySelector<HTMLElement>('.pill-widget') ?? null
  })
  const { navigateToTag, navigateToGraphFocused, jumpToBlock } = useNavigationContext()
  // The bullet's colour (docs/plans/tag-colours.md): a tag's own row takes
  // its colour; a tagged row blends its tags' colours in oklab, leaving out
  // a tag with none yet; a row with no tags that a template seeded takes the
  // template's tag colour. Undefined leaves the bullet on the accent.
  const tagColors = useTagColors()
  // The tints themselves, one a tag, in the order the tags stand on the row:
  // the halo draws them as a gradient (`haloGradient`), the glyph their blend.
  const ownTints = useMemo((): readonly string[] => {
    const ownName = tagColors.byId.get(item.block.id)
    const ownColor = ownName === undefined ? undefined : tagColors.byName.get(ownName)
    if (ownColor !== undefined) return [tagTintVar(ownColor)]
    if (tags.length > 0) {
      const tints: string[] = []
      for (const tag of tags) {
        const color = tagColors.byName.get(tag)
        if (color !== undefined) tints.push(tagTintVar(color))
      }
      return tints
    }
    const templateColor = item.block.templateTag ? tagColors.byName.get(item.block.templateTag) : undefined
    return templateColor === undefined ? [] : [tagTintVar(templateColor)]
  }, [tagColors, item.block.id, tags, item.block.templateTag])
  const ownTint = useMemo((): string | undefined => blendTagTints(ownTints) ?? undefined, [ownTints])
  // Where the row shows can colour its bullet alone (a field's name in a
  // Properties table, its tag's colour); a pill keeps the row's own.
  const bulletTint = decoration.bulletTint ?? ownTint
  const bulletTints = decoration.bulletTint === undefined ? ownTints : undefined

  const closeTagInput = useCallback(() => {
    setTagInputOpen(false)
    setTagInputTargetIds(null)
  }, [])
  // Prevents concurrent keyboard operations on the same block (e.g. rapid Enter
  // presses that would otherwise each call createBlock with the same position).
  const isProcessing = useRef(false)
  // The block's note (O6), for callbacks declared above `liveBlock`.
  const noteRef = useRef('')
  // Alt+Enter from the editor or the pill; set once the note's state exists.
  const openNoteRef = useRef<() => void>(() => {})
  // Re-reads the row as typing does, for callbacks declared above
  // `rereadRow`; set once it exists.
  const rereadRowRef = useRef<() => void>(() => {})
  const ctx = useOutlinerContext()
  const { bump, shownList, heldList, hiddenIn, unwrapAhead, wrapperStays, viewAhead } = useDataVersion()
  // Whether this row's parent is a wrapper, one link with rows of its own: a
  // gesture that leaves it empty collapses it to a clone of its node. One
  // that stands elsewhere too stays as it is (`convertToClone`), and so does
  // one whose node has no other place, read ahead (`wrapperStays`): a link
  // to a node in no other place stays a link.
  const parentRowIsWrapper = useCallback(() => {
    const row = grandparentBlockId ? shownList(grandparentBlockId)?.find((r) => r.placement.id === parentPlacementId) : undefined
    return row !== undefined && parseSoleLink(row.block.content) !== null && row.placementCount <= 1 && !wrapperStays(row.placement.id)
  }, [grandparentBlockId, parentPlacementId, shownList, wrapperStays])
  const { ensureExpanded, isCollapsed: isCollapsedKey, toggleCollapsed: toggleCollapsedKey } = useCollapseContext()
  useEffect(() => {
    if (isUnnamedDefinition && collapseKey === undefined) ensureExpanded(effectiveCollapseKey)
  }, [isUnnamedDefinition, collapseKey, effectiveCollapseKey, ensureExpanded])

  // The property picker, on any row in a tag's Fields that is not bound
  // yet (docs/plans/fields-property-picker.md). A surface that brings its
  // own gestures keeps its own keys.
  const fieldPickerEnabled =
    parentKind === FIELDS_KIND &&
    !isPropertyDefinition &&
    Boolean(tagContext) &&
    item.placement !== null &&
    rowGestures === undefined
  // Bind what was picked (or create by the typed name), then open a new
  // empty row below it (P2). One undo step for both.
  const pickField = useCallback(async (choice: FieldChoice) => {
    const placement = item.placement
    if (placement === null || isProcessing.current) return
    isProcessing.current = true
    try {
      const text = divRef.current ? serializeEditorDOM(divRef.current) : ''
      // Create binds by the row's name, so the name has to be saved first;
      // the typing run is committed now so it undoes before the pick does.
      if (choice === null) await rawLocalDataService.updateBlock(item.block.id, text, null)
      flushTextEdit()
      let bound: BoundFieldRow | null = null
      await historyStore.batch('pick-field', async () => {
        // An ad-hoc key becomes a property first, in the same undo step.
        const defId =
          choice === null
            ? null
            : 'defId' in choice
              ? choice.defId
              : (await recordPromoteAdhocKey(choice.adhocKey)).definitionId
        bound = await localDataService.bindTypedFieldRow(item.block.id, defId)
        if (bound === null) return
        historyStore.run({ kind: 'bindTypedFieldRow', bound }, bound.placeholderId)
      }, item.block.id)
      // What is undone is adding a field: the row, its name and the pick go
      // in one press (the user's answer, 2026-10-05).
      if (bound !== null) historyStore.absorbRow(item.block.id, placement.id)
      const done = bound as BoundFieldRow | null
      const replaced = done?.replacements[0]
      // A new property's first question is its type: open its settings once.
      if (done?.defWasCreated && replaced) ensureExpanded(`propdef:${replaced.createdPlacementId}`)
      bump()
      // The caret rests on + Add field, which takes typing: a letter starts
      // the next field, Enter an empty one; no empty row is left behind
      // (your answer of 2026-11-13; a pick opened an empty row below).
      if (done !== null) ctx.requestFocus(addFieldKey(parentBlockId))
    } finally {
      // Held through the focus move, so the typed row's blur — which fires
      // as focus leaves it — does not bind it a second time by name.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [item.placement, item.block.id, parentBlockId, ensureExpanded, bump, ctx])
  const fieldPicker = useFieldNamePicker({
    enabled: fieldPickerEnabled,
    tag: tagContext ?? null,
    initialText: item.block.content,
    onPick: pickField,
    rowEl: () => divRef.current?.closest('.outline-item-row') ?? null,
  })
  const { portalLinkIdFor, openPortal, togglePortal, closePortal } = usePortalContext()
  // Portal + references state are keyed by placement id and shared
  // across every rendering of that placement. When the same block
  // appears inside an expansion (portal contents, references panel
  // entry), reading the same "open" state would re-render the
  // expansion → render the block again → render the same expansion
  // → infinite recursion. `useExpansionDepth` tracks how many
  // expansion boundaries (PortalView, ReferencesSection) we've
  // crossed; past `MAX_EXPANSION_DEPTH` we suppress both surfaces so
  // the chain terminates. The first expansion the user triggers
  // (alt-click portal, or references-badge click) still works — only
  // the recursion is cut.
  const expansionDepth = useExpansionDepth()
  const expansionAllowed = expansionDepth < MAX_EXPANSION_DEPTH
  // `belowSlots` is read here and for the children below — it shipped with
  // R0 declared and ignored. Every role names every slot, so this changes
  // nothing for a tree row; a property value asks for its children, its
  // fields and its references (fields since 2026-10-13), and a date value
  // for `['references']` alone.
  const portalLinkId =
    expansionAllowed && decoration.belowSlots.includes('portal')
      ? portalLinkIdFor(rowKey)
      : null
  const references = useReferencesContext()
  // References: ALLOWED on listing rows. The badge on a
  // references-panel entry should expand that entry's own references
  // panel inline — same gesture, same outcome, regardless of whether
  // the row sits in the main outliner or in another panel. Each click
  // is explicit; users opening a deep chain of nested panels is a
  // bounded interaction, not a render loop.
  const referencesOpen = expansionAllowed && references.isOpen(rowKey)
  const { navigateToBlock } = useNavigationContext()
  const isSearchKind = item.block.kind === 'search'
  // A search node's query panel is its editor: off where the surface shows
  // none (the sidebar lists its results alone, R4; the Trash).
  const searchPanel = isSearchKind && decoration.editors
  // A closed row its list brought draws its bullet and its task count from
  // its facts (EA6), and reads its rows as it opens. A tag, its Fields and
  // Template and its drawn Template read theirs as before: they draw what
  // they hold.
  const rowFacts = item.facts
  const readsChildren =
    rowFacts === undefined ||
    !stateCollapsed ||
    isLiveTag ||
    isSearchKind ||
    (tagContext != null && parentKind == null && tagSlotKind(item.block.kind) !== null) ||
    isDrawnTemplate(item.block.id)
  // The filtered list this row stands under, and the one its own rows show
  // under: its own when its view filters (docs/plans/view-filter.md).
  // The Library's filter picks its nodes alone; the rows under one show
  // whole (docs/plans/library-filter.md). Its own rows keep it above them,
  // so their hold still goes out.
  const filterAbove = useListFilter()
  const filterHere = item.block.view?.where != null && !isSearchKind ? item.block.id : filterAbove === LIBRARY_BLOCK_ID ? null : filterAbove
  const { items: storedChildren, loading: childrenLoading, held: childrenHeld, want: wantChildren } = useChildren(
    item.block.id,
    readsChildren,
    filterHere !== null ? { within: filterHere } : undefined,
  )
  // A long list open here shows its first rows, and a press for the next
  // (EA10, docs/plans/ea10-long-lists-by-window.md, §5): the rows it holds
  // are the list's first, and these many more follow.
  const moreChildren = !isSearchKind && readsChildren && !childrenLoading ? childrenHeld.length - storedChildren.length : 0
  // Track whether this row has ever had children — gate for the reactive
  // wrapper-collapse effect below. Without it, the effect would fire on
  // initial mount (when children are briefly [] during the first fetch)
  // and try to collapse rows that never had local children to begin with.
  const hadChildrenRef = useRef(false)
  // Search nodes derive their visible children from the filter; we still
  // call useChildren above so hook order stays stable across renders.
  const { query: searchQuery } = useSearchQuery(isSearchKind ? item.block.id : '')
  const safeQuery: SearchQuery | null = isSearchKind ? searchQuery : null
  // The row and everything under it: while the user works in there, a
  // result that stops matching stays until they move on.
  const searchRegionRef = useRef<HTMLDivElement>(null)
  const { items: searchChildren } = useSearchResults(item.block.id, safeQuery, { holdWithin: searchRegionRef })
  // A surface that leaves `children` out of its slots shows none, and the
  // row has nothing to open: a date value links to its day
  // (docs/plans/clones-pills-links.md, decision 6).
  // An open tag's rows end in its Template, drawn while it has none
  // (docs/plans/tag-page-config-only.md), once its rows have loaded.
  const tagRows = useMemo(
    () => (isLiveTag && decoration.editors && !childrenLoading ? withTagSlots(item.block.id, storedChildren) : storedChildren),
    [isLiveTag, decoration.editors, childrenLoading, item.block.id, storedChildren],
  )
  const children = !decoration.belowSlots.includes('children')
    ? NO_ROWS
    : isSearchKind ? searchChildren : tagRows
  // A field's own rows sit under the setting they belong to, drawn there
  // and left out of the children drawn below: its search under Values ·
  // Nodes, its Options under Values · Fixed options, its search hidden
  // while Values is anything else (`lib/definition-rows.ts`). Everything
  // else reads the children as the file holds them.
  const definitionMode = usePropertyDefinitionMode(isPropertyDefinition ? item.block.id : null)
  const ownRows = useMemo(
    () => definitionRows(definitionMode, children, hasDefinitionRows),
    [definitionMode, children, hasDefinitionRows],
  )
  const addTagSlotRow = useAddTagSlotRow()
  // A tag's Fields or Template: a list that ends in its + row
  // (docs/plans/tag-page-config-only.md).
  const slotKind = tagContext && parentKind == null ? tagSlotKind(item.block.kind) : null
  // While its list loads, or while it reads none, a listed row's facts count its rows.
  const childCount =
    !decoration.belowSlots.includes('children') || isSearchKind || (readsChildren && !childrenLoading)
      ? children.length
      : (rowFacts?.children ?? children.length)
  const hasChildren = childCount > 0
  // A tag's `Fields` lists the fields it inherits first (T7), so it has
  // something under it even with no bindings of its own.
  const { value: inheritedFields, loaded: inheritedLoaded } = useInheritedTagFieldsLoaded(item.block.kind === FIELDS_KIND ? (tagContext ?? null) : null)
  const hasInheritedFields = inheritedFields.length > 0
  // Open whatever its state, and so out of a fold's reach: a calendar day
  // in the continuous calendar, its rows the day; a tag's drawn Template;
  // and a tag's list that shows nothing, its own rows or inherited ones,
  // once both are read, its + row all it holds. Read too early, a list
  // with rows still loading looked empty, out of reach, and a quick
  // Cmd+Opt+→ passed it by. The row reports it (`foldable`), from this one
  // value, so the level keys never fold a row that can't close
  // (docs/plans/levels-never-stall.md).
  const openWhatever =
    decoration.dayHeading === true ||
    isDrawnTemplate(item.block.id) ||
    (slotKind !== null && !childrenLoading && inheritedLoaded && !hasChildren && !hasInheritedFields)
  const collapsed = openWhatever ? false : stateCollapsed
  // The fields its list's read brought (EA6), or read here, for a row built
  // elsewhere: its open table reads its own.
  const { properties } = useBlockProperties(item.block.id, item.facts === undefined)
  const fields = item.facts?.fields ?? (properties.some(p => p.values.length > 0) ? 'held' : properties.some(p => p.source === 'tag') ? 'shown' : 'none')
  // A search node's too: its tags bind fields as any node's do (2026-10-11).
  // A value row's too (2026-10-13): the same node shows the same fields
  // wherever it is. A node already up the chain (a value whose fields name
  // the holder back) opens no second table, or the two would nest for ever,
  // as the children's cycle guard below stops a clone of an ancestor.
  const hasProperties =
    decoration.belowSlots.includes('properties') &&
    !ancestorIds.includes(item.block.id) &&
    fields !== 'none'
  // Fields count as content once one holds a value (2026-10-13). A tag's
  // empty fields open onto their tray, which is something to open and no
  // content; a field set by a system variable is no one's writing either.
  const hasFilledProperties = hasProperties && fields === 'held'
  // Search nodes always reveal a setup panel under the row, so the bullet's
  // expand/collapse glyph should appear even when the result list is empty.
  // A definition earns a disclosure triangle from its settings rows even
  // with no children of its own.
  const hasHiddenContent = hasChildren || hasInheritedFields || hasProperties || searchPanel || hasSettingsRows
  // What the folded bullet's disc says: the same, with only filled fields.
  const hasContent = hasChildren || hasInheritedFields || hasFilledProperties || searchPanel || hasSettingsRows
  // When this row is the primary row of a non-collapsible host (an in-place
  // portal panel via Alt+Click), `BlockRowShell` forces the body open
  // regardless of the row's own collapse state — so a togglable bullet there
  // would only swap glyphs without changing what's visible. Strip the
  // collapse affordance from the bullet in that case.
  const isInNonCollapsibleHost = belowSlotAppend != null
  const bulletHasHiddenContent = isInNonCollapsibleHost ? false : hasHiddenContent
  // The row's open fold shows something besides rows: a search node's
  // query, or its Properties section. Cmd+Opt+← closes the row with its
  // level, rows under it or none; the query panel keeps its own state (your
  // answers of 2026-11-13).
  const foldShows = !collapsed && (searchPanel || hasProperties || hasInheritedFields || hasSettingsRows)

  // Reactive wrapper-collapse: when this row's local children transition from
  // some-to-zero AND its content is a sole-link to a different block (i.e.
  // it's a wrapper), collapse it back into a placement of the canonical.
  // This is the catch-all that doesn't require every delete path (marquee,
  // drag-out, blur auto-trash, Backspace, context-menu Delete, etc.) to
  // explicitly invoke `maybeCollapseWrapper` — we just react to the children
  // list changing. The `hadChildrenRef` gate avoids firing on initial mount
  // when `children` is briefly `[]` during the first fetch.
  useEffect(() => {
    if (childCount > 0) {
      hadChildrenRef.current = true
      return
    }
    if (!hadChildrenRef.current) return
    if (isSearchKind) return // search results aren't real placements
    if (PROTECTED_IDS.has(item.block.id)) return
    const soleLink = parseSoleLink(item.block.content)
    if (!soleLink) return
    if (soleLink.id === item.block.id) return // self-link — not a wrapper
    // Reset before firing so a future re-mount with the same blockId
    // doesn't mis-flag the next "0 → ?" transition as collapse-eligible.
    hadChildrenRef.current = false
    let cancelled = false
    void (async () => {
      // Re-check children right before the call: a structural op (Tab indent
      // moving a child onto this row) may have re-populated it between the
      // render that emptied it and this microtask.
      const remaining = await localDataService.getChildren(item.block.id)
      if (cancelled || remaining.length > 0) return
      try {
        const newPlacementId = await recordConvertToClone(rowKey, item.block.id, soleLink.id)
        // Refresh the parent so the row swaps from "wrapper W" to "clone of
        // X", one row to the user: it neither leaves nor arrives.
        bump(undefined, undefined, { swapped: [[rowKey, newPlacementId]] })
      } catch {
        // Canonical missing/trashed — leave the wrapper alone rather than
        // throwing in an effect.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    childCount,
    item.block.id,
    item.block.content,
    rowKey,
    parentBlockId,
    isSearchKind,
    bump,
  ])

  // A row with a content cell is that cell, whatever its block's role: a
  // Date value's own block takes the calendar's read-only render where it
  // is named as a row, and stays its holder's date cell in the table.
  const isCalendarBlock = decoration.bullet === 'calendar-readonly' && decoration.contentCell === null

  // Rendering + reference counts subscribed to `block:<id>` so the row
  // updates immediately when references/clones are added or removed
  // elsewhere (e.g. a clone deleted from the references panel). The
  // snapshot on `item` is only refreshed when this row's parent's
  // children-fetch reruns — which doesn't happen when an action
  // touches a placement under a DIFFERENT parent, leaving the row
  // stale (pill stays a pill, reference badge keeps the old count)
  // until something else triggers a refetch. Hoisted to this position
  // so the auto-trash branches in `handleBackspaceEmpty` and
  // `handleBlur` can read live values when they fire. Mirrors the
  // pattern used in PropertyValueOutlineItem.
  //
  // A row its list's read brought carries them (`item.facts`, EA6), and the
  // landing reads the list again when they change: it reads nothing.
  const listed = item.facts
  // And the tags of the nodes its links point at, which tint those links
  // while it shows (`lib/link-tags.ts`).
  useHeldLinkTags(listed?.links)
  const blockTopicVersion = useTopicVersion(listed === undefined ? `block:${item.block.id}` : COUNTS_IDLE_TOPIC)
  const [readRenderingCount, setLiveRenderingCount] = useState(
    item.placementCount + (item.propValueRefCount ?? 0),
  )
  const [readReferenceCount, setLiveReferenceCount] = useState(item.referenceCount)
  const [readIsClone, setLiveIsClone] = useState(item.isClone ?? false)
  // The places an edit reaches, the Library entry left out (D3): what the
  // "editing in N places" warning counts. Zero until it arrives, so the
  // warning never shows off a count that includes the Library.
  const [readPlaceCount, setLivePlaceCount] = useState(0)
  const liveRenderingCount = listed === undefined ? readRenderingCount : item.placementCount + (item.propValueRefCount ?? 0)
  const liveReferenceCount = listed === undefined ? readReferenceCount : item.referenceCount
  const liveIsClone = listed === undefined ? readIsClone : item.isClone ?? false
  const livePlaceCount = listed === undefined ? readPlaceCount : listed.places
  const placementId = item.placement?.id ?? null
  // The row the counts were last read for: the window's check reads them
  // again once a landing settles (EA6).
  const countsReadFor = useRef<string | null>(null)
  useEffect(() => {
    if (listed !== undefined) return
    let cancelled = false
    Promise.all([
      localDataService.getRenderingCount(item.block.id),
      localDataService.getReferenceCount(item.block.id),
      placementId === null ? Promise.resolve(false) : localDataService.isClonePlacement(placementId),
      localDataService.getPlaceCount(item.block.id),
    ])
      .then(([rendering, refs, clone, places]) => {
        if (cancelled) return
        setLiveRenderingCount(rendering)
        setLiveReferenceCount(refs)
        setLiveIsClone(clone)
        setLivePlaceCount(places)
        countsReadFor.current = `${item.block.id}/${placementId ?? ''}`
      })
      .catch(() => {
        // Block missing — leave snapshots as-is; the row is on its way out.
      })
    return () => { cancelled = true }
  }, [item.block.id, placementId, blockTopicVersion, listed])
  useShownCheck(
    () => (listed === undefined && countsReadFor.current === `${item.block.id}/${placementId ?? ''}` ? `the counts of ${item.block.id} at ${placementId ?? 'its value'}` : null),
    () => Promise.all([
      localDataService.getRenderingCount(item.block.id),
      localDataService.getReferenceCount(item.block.id),
      placementId === null ? Promise.resolve(false) : localDataService.isClonePlacement(placementId),
      localDataService.getPlaceCount(item.block.id),
    ]),
    [liveRenderingCount, liveReferenceCount, liveIsClone, livePlaceCount],
  )

  // Enter mid-text holds the row's tail (`holdSplitTail`) until the new row
  // is in a list this row renders, its siblings or its children, and cuts
  // the row to its head in that commit, before paint: the tail goes from one
  // row to the next in one frame (docs/plans/u3a-one-commit-edits.md §3).
  const pendingCutRef = useRef<{ newBlockId: string; head: string } | null>(null)
  const applyPendingCut = useCallback(() => {
    const cut = pendingCutRef.current
    pendingCutRef.current = null
    const el = divRef.current
    if (cut !== null && el !== null && serializeEditorDOM(el) !== cut.head) setEditorContent(el, cut.head)
  }, [])
  useLayoutEffect(() => {
    const cut = pendingCutRef.current
    if (cut === null) return
    const id = cut.newBlockId
    if (siblings.some((s) => s.block.id === id) || children.some((c) => c.block.id === id)) applyPendingCut()
  }, [siblings, children, applyPendingCut])

  // A1 + normal Enter: create sibling above (cursor at start) or split block.
  const handleEnter = useCallback(
    // `below`: the new row goes after this one even when the text is empty,
    // as Cmd+Enter leaves a code block (C3).
    async (head: string, tail: string, opts: { below?: boolean } = {}) => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
      if (atLibraryTop) { ringBell(); return }
      // Enter at the start with a selection cut out: the row keeps what
      // followed the selection (`cutsStart`), so its text changes.
      const rowText = divRef.current ? serializeEditorDOM(divRef.current) : item.block.content
      const cutsStart = head === '' && !opts.below && tail !== rowText
      // Enter inside a tag's or a field's name rings and changes nothing
      // (`configSplitRefused`): a name is changed by typing in its row.
      // A selection cut from the start of one rings too: the name changes by typing.
      if (configRow !== null && (configSplitRefused(configRow, head, tail) || cutsStart)) { ringBell(); return }
      // A field's own row drawn under its Values setting (its search, its
      // Options) makes no sibling: the row would land in the file after it
      // and be drawn below the settings, the caret jumping past them, as a
      // merge across them would. It rings and changes nothing, from the
      // end, the middle or the start of its text. An option, a child of the
      // Options row, still makes the next option.
      if (
        (item.block.kind === 'search' || item.block.kind === OPTIONS_KIND) &&
        divRef.current?.closest('.settings-row-children') != null
      ) { ringBell(); return }
      // A tag holds its configuration alone (docs/plans/tag-page-config-only.md):
      // Enter at the end of an open tag rings, as at its page's title; at its
      // start it still makes the tag above.
      if (isTagBlock && hasSettingsRows && !collapsed && (head !== '' || opts.below === true)) {
        ringBell()
        return
      }
      if (isProcessing.current) return
      isProcessing.current = true
      // Enter on Fields or Template makes a first row inside, open or
      // closed, empty or not, wherever the caret is, and opens it.
      if (slotKind !== null) {
        // At the key (P4): the empty first row, where the window holds the
        // container's rows and a row made in it takes no tag.
        if (madeUnderKnown(item.block.id) === null) {
          const at = Date.now()
          const madeId = newBlockId(at)
          const made = slotEdit({ ...item, placement }, heldList(item.block.id) ?? null, { blockId: madeId, placementId: crypto.randomUUID(), at }, hiddenIn)
          if (made !== null && editAtKey({ label: 'enter-split', ...made, primaryBlockId: item.block.id })) {
            ensureExpanded(effectiveCollapseKey)
            ctx.requestFocus(madeId)
            isProcessing.current = false
            return
          }
        }
        try {
          let made: string | null = null
          await historyStore.batch('enter-split', async () => {
            const created = await localDataService.createBlock(
              '',
              null,
              item.block.id,
              generateKeyBetween(null, storedChildren[0]?.placement.position ?? null),
            )
            made = created.block.id
          }, item.block.id)
          ensureExpanded(effectiveCollapseKey)
          bump([`children:${item.block.id}`])
          if (made !== null) ctx.requestFocus(made)
        } finally {
          isProcessing.current = false
        }
        return
      }
      // Enter on a task makes another task (O8, user 2026-09-26): the new
      // row gets an unticked box, in the same undo step.
      const carryTask = async (newBlockId: string) => {
        if (taskState !== null) await recordSetTaskState(newBlockId, null, 'todo')
      }
      // Text typed before the caret reaches the new row goes there.
      const hold = divRef.current ? holdEnterTyping(divRef.current) : null
      let landed = false
      const landIn = (newBlockId: string, col?: number) => {
        ctx.requestFocus(newBlockId, col)
        hold?.landIn(newBlockId)
        landed = true
      }
      // At the key, from what the window shows (P4): the new row, with ids
      // and a time made here, and the row cut to its head, with what the
      // block it goes under gives it, as read ahead (`lib/child-tags.ts`).
      if ((atKeyRow || configRow !== null) && !opts.below) {
        const where = head === '' ? 'above' : hasChildren && !collapsed ? 'first' : 'after'
        const under = where === 'first' ? item.block.id : parentBlockId
        const takes = under === null ? undefined : madeUnderKnown(under)
        const madePlacementId = crypto.randomUUID()
        // A row a tag's Template gives rows to shows them where it opens as
        // it's made: the main process's way, which reads them.
        if (under !== null && takes !== undefined && (takes === null || takes.facts.children === 0 || isCollapsedKey(madePlacementId))) {
          const at = Date.now()
          const madeId = newBlockId(at)
          const split: Split = {
            row: { ...item, placement },
            list: siblings,
            children: where === 'first' ? (shownList(item.block.id) ?? null) : null,
            head,
            tail,
            before: divRef.current ? serializeEditorDOM(divRef.current) : item.block.content,
            where,
            made: { blockId: madeId, placementId: madePlacementId, at },
            task: taskState !== null ? 'todo' : null,
            hidden: hiddenIn,
            under: takes,
          }
          const made = configRow === null ? splitEdit(split) : configSplitEdit(configRow, split)
          // A tail was on screen a moment ago, in this row: its new row shows
          // it at once, with no fade (lib/row-presence.ts).
          if (made !== null && editAtKey({ label: 'enter-split', ...made, primaryBlockId: item.block.id, ...(tail !== '' && where !== 'above' ? { still: [madeId] } : {}) })) {
            // The row keeps its tail until the list shows the new row, and
            // drops it in that commit (the layout effect below).
            if (where !== 'above') pendingCutRef.current = { newBlockId: madeId, head }
            else if (cutsStart) pendingCutRef.current = { newBlockId: madeId, head: tail }
            // The caret goes to the start of the new row (SPEC §11.3).
            landIn(madeId, where === 'above' ? undefined : 0)
            isProcessing.current = false
            return
          }
        }
      }
      try {
        await historyStore.batch('enter-split', async () => {
          // A1: cursor was at position 0 — create empty sibling above and
          // focus it. This is the same intent regardless of row kind: the
          // user pressed Enter to start typing somewhere new, so the caret
          // moves to the new (empty) row. On regular rows the prior
          // "cursor stays" behavior left the caret stranded at position 0
          // of the unchanged row with no visible indication that a new
          // row appeared above.
          if (head === '' && !opts.below) {
            const prevSibling = siblings[selfIndex - 1]
            const created = await localDataService.createBlock(
              '',
              null,
              parentBlockId,
              generateKeyBetween(prevSibling?.placement.position ?? null, placement.position),
            )
            await carryTask(created.block.id)
            // A selection from the start was cut out: the row keeps its tail.
            if (cutsStart) {
              await localDataService.updateBlock(item.block.id, tail, null)
              pendingCutRef.current = { newBlockId: created.block.id, head: tail }
            }
            bump()
            landIn(created.block.id)
            return
          }

          // Save head to current block (DOM was already updated by useBlockEditor).
          if (head !== item.block.content) {
            await localDataService.updateBlock(item.block.id, head, null)
          }

          let newItem
          if (hasChildren && !collapsed) {
            // Block has visible children. Insert as the new first child so the
            // cursor lands on the row immediately below the current block.
            const firstChildPos = children[0]?.placement.position ?? null
            newItem = await localDataService.createBlock(
              tail,
              null,
              item.block.id,
              generateKeyBetween(null, firstChildPos),
            )
          } else {
            // No visible children — create as sibling after this block.
            const nextSibling = siblings[selfIndex + 1]
            newItem = await localDataService.createBlock(
              tail,
              null,
              parentBlockId,
              generateKeyBetween(
                placement.position,
                nextSibling?.placement.position ?? null,
              ),
            )
          }
          await carryTask(newItem.block.id)
          // The row keeps its tail until the list shows the new row, and
          // drops it in that commit (the layout effect below).
          pendingCutRef.current = { newBlockId: newItem.block.id, head }
          // The caret goes to the start of the new row, before the text that
          // moved into it (SPEC §11.3).
          landIn(newItem.block.id, 0)
          // A tail was on screen a moment ago, in this row: its new row
          // shows it at once, with no fade (lib/row-presence.ts).
          bump(undefined, undefined, tail !== '' ? { still: [newItem.block.id] } : undefined)
        }, item.block.id)
      } finally {
        if (!landed) hold?.release()
        isProcessing.current = false
      }
    },
    [
      hasChildren,
      collapsed,
      children,
      item.block.id,
      item.block.content,
      item.placement?.position,
      parentBlockId,
      ctx,
      bump,
      siblings,
      selfIndex,
      taskState,
      isTagBlock,
      hasSettingsRows,
      slotKind,
      storedChildren,
      ensureExpanded,
      effectiveCollapseKey,
      item,
      atKeyRow,
      shownList,
      configRow,
      heldList,
      ringBell,
      isCollapsedKey,
    ],
  )

  // A paste of rows, and Duplicate (docs/plans/rows-on-the-clipboard.md):
  // whole rows beside this one, its text as it is. After a paste the caret
  // goes to the end of the last row made; after a Duplicate, to the copy,
  // where it stood in this row.
  const rowsClipboard = useRowsClipboard()
  const handleRowsPaste = useCallback(
    async ({ payload, text, asClones, at }: { payload: string | null; text: string; asClones: boolean; at: 'before' | 'after' | 'replace' }) => {
      const placement = item.placement
      if (placement === null) return false
      const result = await rowsClipboard.paste({ target: { kind: at, placementId: placement.id }, payload, text, asClones }, atKeyRow)
      if (result === null || result.rows.length === 0) {
        ringBell()
        return false
      }
      if (result.refused > 0) ringBell()
      if (result.lastBlockId !== null) ctx.requestFocus(result.lastBlockId)
      return true
    },
    [item.placement, rowsClipboard, ctx, atKeyRow, ringBell],
  )
  const handleDuplicate = useCallback(
    async (caret: number) => {
      const placement = item.placement
      if (placement === null) return
      const result = await rowsClipboard.duplicate([{ placementId: placement.id, blockId: item.block.id }], atKeyRow)
      const copy = result?.rows[0]
      if (copy === undefined) {
        ringBell()
        return
      }
      ctx.requestFocus(copy.blockId, caret)
    },
    [item.placement, item.block.id, rowsClipboard, ctx, atKeyRow, ringBell],
  )

  // Multi-line paste: the editor has split the current block at the cursor
  // (head/tail) and already updated the DOM to show `head + lines[0]`. We
  // persist that change and create siblings for the remaining lines, with
  // `tail` appended to the last new sibling. Cursor lands at the end of
  // the last new block.
  const handleMultiLinePaste = useCallback(
    async ({ head, tail, lines, before }: { head: string; tail: string; lines: string[]; before: string }) => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
      if (atLibraryTop) { ringBell(); return }
      if (isProcessing.current) return
      if (lines.length < 2) return
      // At the key, from what the window shows (P4): the row's head and first
      // line, and a row for each other line after it, the last holding the
      // tail, with what the row's parent gives a new row, as read ahead.
      const contents = lines.slice(1).map(textToContent)
      contents[contents.length - 1] = joinContent(contents[contents.length - 1] ?? '', tail)
      const takes = parentBlockId === null ? undefined : madeUnderKnown(parentBlockId)
      const ids = contents.map(() => ({ blockId: '', placementId: crypto.randomUUID() }))
      // Rows a tag's Template gives rows to, open as they're made: the main process's way.
      if (atKeyRow && parentBlockId !== null && takes !== undefined && (takes === null || takes.facts.children === 0 || ids.every((m) => isCollapsedKey(m.placementId)))) {
        const at = Date.now()
        for (const m of ids) m.blockId = newBlockId(at)
        const made = linesEdit({
          row: { ...item, placement },
          list: siblings,
          content: joinContent(head, textToContent(lines[0] ?? '')),
          before,
          contents,
          made: ids,
          at,
          hidden: hiddenIn,
          under: takes,
          // Text from outside Aleph: a row it alone wrote is marked pasted (F6).
          pasted: { tail },
        })
        const last = made?.edit.ops.at(-1)
        // The editor rewrote the row before the key's step: the step is told
        // where the caret stood, where the paste went in, after the head.
        if (made !== null && last?.kind === 'create' && editAtKey({ label: 'paste-multi-line', ...made, primaryBlockId: item.block.id, caretBefore: contentToVisibleText(head).length })) {
          // The caret goes to the end of the last row made.
          ctx.requestFocus(last.blockId)
          return
        }
      }
      isProcessing.current = true
      try {
        // The editor rewrote the row before this step opened, so the step is
        // told where the caret stood: where the paste went in, after the head.
        await historyStore.batch('paste-multi-line', async () => {
          // A row the paste alone wrote is marked pasted (F6), as at the key.
          const marks = pastedOrigins(before, tail, lines.length - 1)
          // Save the new content for the current block.
          // Joined as pieces, and the pasted lines read as typed text: a
          // code span at a seam stays code, backticks make code (C2).
          const newCurrentContent = joinContent(head, textToContent(lines[0] ?? ''))
          if (newCurrentContent !== item.block.content) {
            const origin = marks.row ? { origin: { before: item.facts?.origin ?? null, after: 'pasted' } } : {}
            await localDataService.updateBlock(item.block.id, newCurrentContent, null, origin)
          }

          // Build the list of sibling contents for lines[1..N-1], with tail
          // appended to the last entry.
          const siblingContents = lines.slice(1).map(textToContent)
          const lastIdx = siblingContents.length - 1
          siblingContents[lastIdx] = joinContent(siblingContents[lastIdx] ?? '', tail)

          // Walk monotonically through the position space — start between the
          // current block and its next sibling, and after each insert pin the
          // lower bound to the freshly-generated key so subsequent generations
          // don't collide.
          const nextSibling = siblings[selfIndex + 1]
          const upperBound = nextSibling?.placement.position ?? null
          let lowerBound: string = placement.position
          let lastNewItemId: string | null = null
          for (const [i, lineContent] of siblingContents.entries()) {
            const pos = generateKeyBetween(lowerBound, upperBound)
            const created = await localDataService.createBlock(
              lineContent,
              null,
              parentBlockId,
              pos,
              marks.made[i] === true ? { origin: 'pasted' } : {},
            )
            lastNewItemId = created.block.id
            lowerBound = pos
          }

          if (lastNewItemId) ctx.requestFocus(lastNewItemId)
          bump()
        }, item.block.id, contentToVisibleText(head).length)
      } finally {
        isProcessing.current = false
      }
    },
    [
      item,
      parentBlockId,
      ctx,
      bump,
      siblings,
      selfIndex,
      atKeyRow,
      ringBell,
      isCollapsedKey,
    ],
  )

  // Stable ref so handleEnterEmpty can call the latest handleShiftTab without
  // a forward-reference / stale-closure problem.
  const shiftTabRef = useRef<() => void>(() => {})

  // A2: Enter on empty block → outdent; at a page's top level, with no
  // level to leave, the bell (filed 2026-11-04). An empty task does the
  // same, its box going with it (user 2026-11-14, revising O8's rule of
  // 2026-09-26); Backspace takes its box off.
  const handleEnterEmpty = useCallback(() => {
    if (grandparentBlockId !== null) shiftTabRef.current()
    else ringBell()
  }, [grandparentBlockId, ringBell])

  // A3: Shift+Enter → create first child.
  const handleShiftEnter = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return
    // At the key, from what the window shows (P4): an empty row first under
    // this one, which opens; under a clone, the wrapper made here first. A
    // new wrapper has no tags, so its new row takes none; this row's give
    // it what they give, as read ahead.
    if (atKeyRow) {
      const row = { ...item, placement }
      const wrapper = item.isClone === true ? wrapperFor(row) : undefined
      const wraps = wrapper !== undefined && wrapper !== 'as-is'
      const takes = wraps ? null : madeUnderKnown(item.block.id)
      const madePlacementId = crypto.randomUUID()
      // A row a tag's Template gives rows to, open as it's made: the main process's way.
      if (takes !== undefined && (takes === null || takes.facts.children === 0 || isCollapsedKey(madePlacementId))) {
        const at = Date.now()
        const madeId = newBlockId(at)
        const made = childEdit(row, heldList(item.block.id) ?? null, { blockId: madeId, placementId: madePlacementId, at }, wrapper, hiddenIn, takes)
        if (made !== null && editAtKey({ label: 'shift-enter-create-child', ...made, primaryBlockId: item.block.id })) {
          // Forced open so the new row shows, under the row or its wrapper,
          // which keeps the placement.
          ensureExpanded(placement.id)
          ctx.requestFocus(madeId)
          return
        }
      }
    }
    isProcessing.current = true
    try {
      await historyStore.batch('shift-enter-create-child', async () => {
        // Under a clone the child is local: the row becomes a wrapper first
        // (the clone rule, docs/plans/library-home-clones.md, D4). The
        // node's Library entry, and its one place outside it, take the
        // child into the node.
        let parent = item
        if (await localDataService.isClonePlacement(placement.id)) {
          parent = await recordReifyPlacementToWrapper(
            rowKey,
            item.block.id,
          )
        }
        // After reify, the wrapper has no children yet; fall through with a
        // recomputed firstChildPos against the (possibly new) parent.
        // A closed row its list brought hasn't read its rows: they are read now.
        const parentChildren = parent === item && readsChildren && !childrenLoading
          ? children
          : await localDataService.getChildren(parent.block.id)
        const firstChildPos = parentChildren[0]?.placement.position ?? null
        const newItem = await localDataService.createBlock(
          '',
          null,
          parent.block.id,
          generateKeyBetween(null, firstChildPos),
        )
        // Force the parent open so the user sees the child they just created.
        if (parent.placement) ensureExpanded(parent.placement.id)
        ctx.requestFocus(newItem.block.id)
        // The parent opens: its list mounts in the commit. A wrapper taking
        // this row's slot, and the node's other rows asking the clone rule
        // again, are the change set's.
        bump([`children:${parent.block.id}`])
      }, item.block.id)
    } finally {
      isProcessing.current = false
    }
  }, [children, readsChildren, childrenLoading, item, ctx, bump, ensureExpanded, rowKey, atKeyRow, heldList, isCollapsedKey])

  // Convert this search node into a plain block, materializing the current
  // search results as reference placements under it. Used by both backspace-
  // empty and the "Turn into regular block" context-menu entry. Reference
  // placements (is_reference = 1) are correct here: the user is freezing a
  // dynamic list of @mention-style links to canonical blocks elsewhere —
  // adding a child to one of them should reify locally, not propagate to the
  // canonical block.
  const turnSearchPlain = useCallback(async () => {
    await materializeSearchAsPlain(item.block.id)
    // Its rows were a search's: its own list mounts in the commit.
    bump([`children:${item.block.id}`])
  }, [item.block.id, bump])

  // An empty row going away, on Backspace or blur: the delete the main
  // process decides, then the wrapper it may leave empty. A top-level
  // Library row goes only when it is an orphan (O7): anything else there is
  // used somewhere, and removing it is a decision with a warning.
  // `left`: the caret left the row empty, and Aleph takes it away; the Trash
  // keeps no blank row (your answer of 2026-10-28). Backspace is a delete of
  // yours, and goes as one.
  const deleteEmptyRow = useCallback(async (position: string, left = false) => {
    if (isLibraryEntry) {
      if (item.orphan === true) await recordDissolveLibraryNode(item.block.id, true)
      return
    }
    if (left) await recordRemoveEmptyRow(rowKey, item.block.id, parentBlockId, position)
    else await recordDeleteRendering(rowKey, item.block.id, parentBlockId, position)
    await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
  }, [rowKey, item.block.id, item.orphan, isLibraryEntry, parentBlockId, parentPlacementId, grandparentBlockId, bump])

  const handleBackspaceEmpty = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isProcessing.current) return
    // An empty task loses its box first and stays where it is; the next
    // Backspace removes the row (user 2026-11-14).
    if (unboxTask()) return
    // Search nodes: backspace on an empty title reverts to a plain block
    // and snapshots the current search results as reference children, so the
    // user doesn't lose what they had built.
    if (isSearchKind) {
      isProcessing.current = true
      try {
        await turnSearchPlain()
      } finally {
        isProcessing.current = false
      }
      return
    }
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      // Clones and blocks with children survive a blank backspace — the row
      // stays put and only the cursor hops to the previous editable block.
      // Auto-deleting these would silently destroy meaningful structure
      // (other clone placements, descendant subtrees). Uses the live
      // rendering count so a clone whose other instances were just
      // deleted (references panel, marquee, …) is recognized as a
      // singleton on the very next backspace.
      // A note is content too: a row holding one is kept. So is a done task
      // its view hides, which its count leaves out.
      const holdsHidden = !hasChildren && item.block.view?.hideDone === true && (await localDataService.childPlaces(item.block.id)).length > 0
      if (liveRenderingCount === 1 && !hasChildren && !holdsHidden && noteRef.current === '') {
        // At the key, from what the window shows (P4): the row to the trash.
        // A wrapper it leaves empty becomes a clone of its node, read ahead
        // (`unwrapAhead`), in the same step.
        const emptiesWrapper = siblings.length === 1 && parentRowIsWrapper()
        const unwrap = emptiesWrapper && parentPlacementId !== null ? unwrapAhead(parentPlacementId) : undefined
        const made = atKeyRow && !isLibraryEntry && (!emptiesWrapper || unwrap !== undefined) ? removeEdit({ ...item, placement }, unwrap) : null
        // Its text is gone: an undo brings it back empty, as the list may still hold what it held.
        if (made === null || !editAtKey({ label: 'backspace-trash', ...made, primaryBlockId: item.block.id, texts: new Map([[item.block.id, '']]) })) {
          await historyStore.batch('backspace-trash', () => deleteEmptyRow(placement.position), item.block.id)
          bump()
        }
      }
      if (prevInfo) {
        requestAnimationFrame(() => {
          prevInfo.el.focus()
          setCursorAtEnd(prevInfo.el)
        })
      }
    } finally {
      isProcessing.current = false
    }
  }, [item, liveRenderingCount, ctx, isSearchKind, hasChildren, turnSearchPlain, deleteEmptyRow, siblings, atKeyRow, isLibraryEntry, parentRowIsWrapper, parentPlacementId, unwrapAhead, unboxTask])

  // Phase B: merge transfers children to the surviving block.
  const handleMergeWithPrev = useCallback(
    async (currentContent: string) => {
      if (isProcessing.current) return
      // A merge refused (nothing to join above, a pill or the title there, a
      // block held elsewhere) shakes the row, as other refused keys do.
      if (PROTECTED_IDS.has(item.block.id) || atLibraryTop) { ringBell(); return }
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      if (!prevInfo) { ringBell(); return }
      // The row above is a listing (the search node's last result): joining
      // it would write into a node held somewhere else.
      if (prevInfo.el.closest<HTMLElement>('.outline-item-row')?.dataset.notTreePosition === 'true') { ringBell(); return }
      // The row above is across a field's settings: a field's own row under
      // Values and the field's name, or its other rows, are no text to join.
      if (acrossSettings(divRef.current, prevInfo.el)) { ringBell(); return }
      isProcessing.current = true
      try {
        // At the key, from what the window shows (P4): the row above takes
        // this one's text, note and rows, and this one goes to the trash. A
        // wrapper it leaves empty becomes a clone of its node, read ahead
        // (`unwrapAhead`), in the same step.
        const prevRowEl = prevInfo.el.closest<HTMLElement>('.outline-item-row')
        const prevKey = prevRowEl?.dataset.parentBlockId
        const prevPlacementId = prevRowEl?.dataset.placementId
        const prevRow = prevKey !== undefined && prevPlacementId !== undefined ? shownList(prevKey)?.find((r) => r.placement.id === prevPlacementId) : undefined
        const ownRows = !hasChildren ? [] : readsChildren && !childrenLoading ? children : (heldList(item.block.id) ?? null)
        const placement = item.placement
        const emptiesWrapper = siblings.length === 1 && parentRowIsWrapper()
        const unwrap = emptiesWrapper && parentPlacementId !== null ? unwrapAhead(parentPlacementId) : undefined
        if (atKeyRow && prevRow !== undefined && placement !== null && ownRows !== null && (!emptiesWrapper || unwrap !== undefined)) {
          const prevContent = serializeEditorDOM(prevInfo.el)
          const mergedContent = joinContent(prevContent, currentContent)
          const made = mergeEdit({
            into: prevRow,
            away: { ...item, placement },
            content: mergedContent,
            before: prevContent,
            note: noteRef.current !== '' ? normalizeNote(joinNotes(prevRow.block.note ?? '', noteRef.current)) : null,
            awayRows: ownRows,
            intoRows: heldList(prevRow.block.id) ?? (prevRow.facts?.children === 0 ? [] : null),
            at: Date.now(),
            ...(unwrap !== undefined ? { unwrap } : {}),
            hidden: hiddenIn,
          })
          // A row it holds is placed under the row above already: the merge
          // rings, and nothing changes.
          if (made === 'refused') { ringBell(); return }
          // The leaving row closes as its line's space alone: its rows move
          // into the row above in the same commit (`leaveAsSpace`).
          const showAgain = made !== null ? hideLeavingRow(divRef.current) : () => {}
          if (made !== null && editAtKey({ label: 'merge-prev', ...made, primaryBlockId: prevInfo.blockId, texts: new Map([[item.block.id, currentContent]]) })) {
            setEditorContent(prevInfo.el, mergedContent)
            prevInfo.el.dispatchEvent(new Event('input', { bubbles: true }))
            prevInfo.el.focus()
            // The caret at the join, where the row above's text ends.
            setCursorAt(prevInfo.el, contentToVisibleText(prevContent).length)
            // The row that takes the rows opens, so they stay on screen.
            if (ownRows.length > 0) ensureExpanded(prevPlacementId!)
            return
          }
          showAgain()
        }
        // The merge trashes this row's block: not one that is held or
        // pointed at anywhere else.
        if (!(await canMergeAway(item.block.id))) { ringBell(); return }
        // The rows it moves, and the rows they go after, read as the tree
        // holds them, a done task a view hides among them: a merge leaves
        // none under the row it trashes. A node holds one place under each
        // parent: a row of this one's that stands under the row above
        // already rings the merge before anything is written, where its move
        // refused halfway left the text joined and this row in the trash.
        const moving = await localDataService.childPlaces(item.block.id)
        const prevExistingChildren = moving.length === 0 ? [] : (await localDataService.childPlaces(prevInfo.blockId)).filter((c) => c.placementId !== item.placement?.id)
        if (moving.some((c) => prevExistingChildren.some((p) => p.blockId === c.blockId))) { ringBell(); return }
        const prevContent = serializeEditorDOM(prevInfo.el)
        const mergedContent = joinContent(prevContent, currentContent)
        // Cursor lands at the join in visible-text space, where prev's
        // visible content ends.
        const joinOffset = contentToVisibleText(prevContent).length

        // Update prev block DOM immediately for instant feedback, and hide
        // this row until the commit that removes it.
        const showAgain = hideLeavingRow(divRef.current)
        setEditorContent(prevInfo.el, mergedContent)
        prevInfo.el.dispatchEvent(new Event('input', { bubbles: true }))
        prevInfo.el.focus()

        setCursorAt(prevInfo.el, joinOffset)

        // One history batch wraps content edit + trash + child re-parents so
        // a single Cmd+Z restores all three. The recorded data service
        // auto-records updateBlock and trashBlock; recordMovePlacement
        // records the placement moves with their old parent / position.
        try {
          await historyStore.batch('merge-prev', async () => {
            await localDataService.updateBlock(prevInfo.blockId, mergedContent, null)
            // The row goes, its note stays: joined onto the survivor's.
            if (noteRef.current !== '') {
              const prevNote = (await localDataService.getBlock(prevInfo.blockId)).note ?? ''
              await recordSetBlockNote(prevInfo.blockId, prevNote, joinNotes(prevNote, noteRef.current))
            }
            await localDataService.trashBlock(item.block.id)
            if (moving.length > 0) {
              // The row that takes the children opens, as Tab's does, so they
              // stay on screen where they were.
              const prevPlacementId = prevInfo.el.closest<HTMLElement>('.outline-item-row')?.dataset.placementId
              if (prevPlacementId) ensureExpanded(prevPlacementId)
              let lastPos =
                prevExistingChildren[prevExistingChildren.length - 1]?.position ?? null
              for (const child of moving) {
                const newPos = generateKeyBetween(lastPos, null)
                await recordMovePlacement(
                  child.placementId,
                  item.block.id,
                  child.position,
                  prevInfo.blockId,
                  newPos,
                )
                lastPos = newPos
              }
            }
            // Item is trashed — if its parent was a sole-link wrapper and item
            // was the last child, collapse the wrapper back into a placement.
            await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
          }, prevInfo.blockId)
        } catch (err) {
          showAgain()
          throw err
        }
        bump()
      } finally {
        isProcessing.current = false
      }
    },
    [item, hasChildren, children, readsChildren, childrenLoading, parentBlockId, parentPlacementId, grandparentBlockId, ctx, bump, ensureExpanded, atKeyRow, shownList, heldList, siblings, parentRowIsWrapper, unwrapAhead, ringBell],
  )

  const handleMergeWithNext = useCallback(async () => {
    if (isProcessing.current) return
    // Refused, it shakes the row, as in handleMergeWithPrev.
    const nextInfo = ctx.getNextEditorInfo(item.block.id)
    if (!nextInfo || PROTECTED_IDS.has(nextInfo.blockId)) { ringBell(); return }
    // Merging would delete the next row: a Library node goes only by Delete,
    // and a listing (a search node's first result) is a node held elsewhere.
    const nextRow = nextInfo.el.closest<HTMLElement>('.outline-item-row')
    if (nextRow?.dataset.parentBlockId === LIBRARY_BLOCK_ID || nextRow?.dataset.notTreePosition === 'true') { ringBell(); return }
    // Across a field's settings, as in handleMergeWithPrev.
    if (acrossSettings(divRef.current, nextInfo.el)) { ringBell(); return }
    isProcessing.current = true
    try {
      // At the key, from what the window shows (P4): this row takes the next
      // one's text, note and rows, and the next goes to the trash. The only
      // row of another parent goes the main process's way: its parent may be
      // a wrapper, left empty.
      const nextKey = nextRow?.dataset.parentBlockId
      const nextPlacementId = nextRow?.dataset.placementId
      const nextList = nextKey !== undefined ? shownList(nextKey) : undefined
      const next = nextPlacementId !== undefined ? nextList?.find((r) => r.placement.id === nextPlacementId) : undefined
      const placement = item.placement
      if (atKeyRow && next !== undefined && placement !== null && divRef.current && !(nextList!.length === 1 && next.placement.parentId !== item.block.id)) {
        const nextRows = next.facts?.children === 0 ? [] : (heldList(next.block.id) ?? null)
        const currentContent = serializeEditorDOM(divRef.current)
        const mergedContent = joinContent(currentContent, serializeEditorDOM(nextInfo.el))
        const nextNote = next.block.note ?? ''
        const ownNote = noteRef.current
        const into = { ...item, placement, block: { ...item.block, ...(ownNote !== '' ? { note: ownNote } : {}) } }
        if (ownNote === '') delete into.block.note
        const made = nextRows === null ? null : mergeEdit({
          into,
          away: next,
          content: mergedContent,
          before: currentContent,
          note: nextNote !== '' ? normalizeNote(joinNotes(ownNote, nextNote)) : null,
          awayRows: nextRows,
          intoRows: heldList(item.block.id) ?? (item.facts?.children === 0 ? [] : null),
          at: Date.now(),
          hidden: hiddenIn,
        })
        if (made === 'refused') { ringBell(); return }
        // The next row closes as its line's space alone, as above.
        const showAgain = made !== null ? hideLeavingRow(nextInfo.el) : () => {}
        if (made !== null && editAtKey({ label: 'merge-next', ...made, primaryBlockId: item.block.id, texts: new Map([[next.block.id, serializeEditorDOM(nextInfo.el)]]) })) {
          setEditorContent(divRef.current, mergedContent)
          divRef.current.dispatchEvent(new Event('input', { bubbles: true }))
          divRef.current.focus()
          setCursorAt(divRef.current, contentToVisibleText(currentContent).length)
          // This row takes the next one's rows, and opens to show them.
          if (nextRows !== null && nextRows.length > 0) ensureExpanded(placement.id)
          return
        }
        showAgain()
      }
      // The merge trashes the next row's block: not one that is held or
      // pointed at anywhere else.
      if (!(await canMergeAway(nextInfo.blockId))) { ringBell(); return }
      // Its rows, and the rows they go after, as the tree holds them, a done
      // task a view hides among them; one that stands under this row already
      // rings the merge before anything is written, as above.
      const nextChildren = await localDataService.childPlaces(nextInfo.blockId)
      const nextPlacement = nextInfo.el.closest<HTMLElement>('.outline-item-row')?.dataset.placementId
      const currentExistingChildren = nextChildren.length === 0 ? [] : (await localDataService.childPlaces(item.block.id)).filter((c) => c.placementId !== nextPlacement)
      if (nextChildren.some((c) => currentExistingChildren.some((p) => p.blockId === c.blockId))) { ringBell(); return }
      const currentContent = divRef.current ? serializeEditorDOM(divRef.current) : ''
      const nextContent = serializeEditorDOM(nextInfo.el)
      const mergedContent = joinContent(currentContent, nextContent)
      const cursorOffset = contentToVisibleText(currentContent).length

      // The next row hides until the commit that removes it.
      const showAgain = hideLeavingRow(nextInfo.el)
      if (divRef.current) {
        setEditorContent(divRef.current, mergedContent)
        divRef.current.dispatchEvent(new Event('input', { bubbles: true }))
        divRef.current.focus()
        setCursorAt(divRef.current, cursorOffset)
      }

      try {
        await historyStore.batch('merge-next', async () => {
          await localDataService.updateBlock(item.block.id, mergedContent, null)
          // The next row goes, its note stays: joined onto this row's.
          const nextNote = (await localDataService.getBlock(nextInfo.blockId)).note ?? ''
          if (nextNote !== '') {
            await recordSetBlockNote(item.block.id, noteRef.current, joinNotes(noteRef.current, nextNote))
          }
          await localDataService.trashBlock(nextInfo.blockId)
          if (nextChildren.length > 0) {
            // This row takes the children, and opens to show them.
            if (item.placement) ensureExpanded(item.placement.id)
            let lastPos =
              currentExistingChildren[currentExistingChildren.length - 1]?.position ?? null
            for (const child of nextChildren) {
              const newPos = generateKeyBetween(lastPos, null)
              await recordMovePlacement(
                child.placementId,
                nextInfo.blockId,
                child.position,
                item.block.id,
                newPos,
              )
              lastPos = newPos
            }
          }
        }, item.block.id)
      } catch (err) {
        showAgain()
        throw err
      }
      bump()
    } finally {
      isProcessing.current = false
    }
  }, [item, ctx, bump, divRef, ensureExpanded, atKeyRow, shownList, heldList, ringBell])

  const handleTab = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    // A value (no placement; your answer of 2026-10-09: a field's values are
    // a set) and a listing row (a schema panel, a references entry: not a
    // tree position, where Tab would move the placement under the previous
    // sibling and the row would vanish from the listing) can't indent: the
    // bell, as every no-op indent rings (your third look, same day).
    if (placement === null || !decoration.structural) { ringBell(); return }
    if (isProcessing.current) return
    if (atLibraryTop) { ringBell(); return }
    // The row remounts under its new parent; the caret goes back to this
    // column (SPEC §11.3).
    const caretCol = divRef.current ? getCursorOffsetWithin(divRef.current) : undefined
    // Under the row shown above: in a sorted or grouped list, that is the
    // view's, which your order may put anywhere.
    const prevSibling = viewPrev !== undefined ? viewPrev : siblings[selfIndex - 1]
    if (!prevSibling) { ringBell(); return } // first row — nowhere to indent into
    // A configuration row's Tab the main process refuses: the bell, at the key.
    if (configRow !== null && configMoveRefused(configRow, 'indent')) { ringBell(); return }
    // At the key, from what the window shows (P4): the row above opens, with
    // its rows, and the row goes last under it. Under a clone the row stays
    // local: the clone becomes a wrapper first (the clone rule,
    // docs/plans/library-home-clones.md, D4), made here.
    const wrapper = prevSibling.isClone === true ? wrapperFor(prevSibling) : undefined
    const live = divRef.current ? { blockId: item.block.id, content: serializeEditorDOM(divRef.current) } : undefined
    // Into a list a view orders, the list as the main process read it ahead
    // with the row in it (`viewAhead`).
    const made = !atKeyRow
      ? null
      : (indentEdit({ ...item, placement }, prevSibling, heldList(prevSibling.block.id, item.block.id) ?? null, wrapper, hiddenIn) ?? viewMove(viewAhead(placement.id, prevSibling.block.id), placement))
    if (made !== null && editAtKey({ label: 'tab-indent', ...made, primaryBlockId: item.block.id, ...(live ? { live } : {}) })) {
      ensureExpanded(prevSibling.placement.id)
      // forcePendingFocus, not requestFocus: the block unmounts from this
      // parent and remounts under the row above.
      ctx.forcePendingFocus(item.block.id, caretCol)
      return
    }
    isProcessing.current = true  // set before early returns so blur can't auto-trash
    try {
      // Indented under a clone, the row stays local: the clone becomes a
      // wrapper first (the clone rule, docs/plans/library-home-clones.md,
      // D4), so the row doesn't appear under every place of the node.
      await historyStore.batch('tab-indent', async () => {
        let target = prevSibling
        if (await localDataService.isClonePlacement(prevSibling.placement.id)) {
          target = await recordReifyPlacementToWrapper(
            prevSibling.placement.id,
            prevSibling.block.id,
          )
        }
        const prevChildren = await localDataService.getChildren(target.block.id)
        const lastPrevChild = prevChildren[prevChildren.length - 1]
        const newPosition = generateKeyBetween(lastPrevChild?.placement.position ?? null, null)
        await recordMovePlacement(
          rowKey,
          parentBlockId,
          placement.position,
          target.block.id,
          newPosition,
        )
        // The new parent's row may have been sitting at the default-collapsed
        // initial state (no manual expand toggle since creation). Without
        // this, the freshly-indented child is hidden and the user can't
        // continue typing into it.
        ensureExpanded(target.placement.id)
        // A row of the Tags page Tabbed under the tag above goes into its
        // Template (C2): open that too, so the caret follows the row.
        if (isTagBlock) {
          const template = (await localDataService.getChildren(target.block.id)).find((c) => c.block.kind === TEMPLATE_KIND)
          if (template !== undefined) {
            ensureExpanded(template.placement.id)
            bump([`children:${template.block.id}`])
          }
        }
        // forcePendingFocus, not requestFocus: the block unmounts from this parent and
        // remounts under target, so the focusMap entry for this block is stale.
        ctx.forcePendingFocus(item.block.id, caretCol)
        // The row it went under opens: its list mounts in the commit. The
        // rest is the change set's, the clone rule asked again of a node
        // whose clone became a wrapper.
        bump([`children:${target.block.id}`])
      }, item.block.id)
    } catch {
      // A move the main process refuses (a tag's Fields or Template keeps
      // its rows): heard, and refused.
      ringBell()
    } finally {
      // Defer reset: bump() schedules a re-render that unmounts this element and
      // fires blur. The reset must happen AFTER blur so the isProcessing guard in
      // handleBlur fires correctly and doesn't auto-trash the empty block.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [rowKey, item, siblings, selfIndex, viewPrev, parentBlockId, ctx, bump, ensureExpanded, decoration.structural, isTagBlock, atKeyRow, heldList, viewAhead, configRow, ringBell])

  const handleShiftTab = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    // A value and a listing row can't outdent, as they can't indent (see
    // handleTab): the bell.
    if (placement === null || !decoration.structural) { ringBell(); return }
    if (isProcessing.current) return
    // Out of the Library, or into its top level: neither by keyboard (O7).
    if (atLibraryTop || grandparentBlockId === LIBRARY_BLOCK_ID) { ringBell(); return }
    // The row remounts under its new parent; the caret goes back to this
    // column (SPEC §11.3).
    const caretCol = divRef.current ? getCursorOffsetWithin(divRef.current) : undefined
    isProcessing.current = true  // set before early returns so blur can't auto-trash
    try {
      // The root level (null), or a value's first row ("": the value has no
      // place of its own to land beside; your answer of 2026-10-09): the
      // row stays, and rings.
      if (!grandparentBlockId) { ringBell(); return }
      if (parentIsCalendarBlock) { ringBell(); return } // can't escape a calendar block
      // A configuration row's Shift+Tab the main process refuses: the bell, at the key.
      if (configRow !== null && configMoveRefused(configRow, 'outdent')) { ringBell(); return }
      // At the key, from what the window shows (P4): right after its parent,
      // in the list that shows the parent. A wrapper the row leaves empty
      // becomes a clone of its node, read ahead (`unwrapAhead`).
      const grandparentRows = atKeyRow ? shownList(grandparentBlockId) : undefined
      const parentRow = grandparentRows?.find((r) => r.placement.id === parentPlacementId)
      if (grandparentRows !== undefined && parentRow !== undefined) {
        // A wrapper that stands elsewhere too stays as it is when emptied.
        const emptiesWrapper =
          siblings.length === 1 && parseSoleLink(parentRow.block.content) !== null && parentRow.placementCount <= 1 && !wrapperStays(parentRow.placement.id)
        const made =
          outdentEdit({ ...item, placement }, parentRow, grandparentRows, emptiesWrapper, emptiesWrapper ? unwrapAhead(parentRow.placement.id) : undefined, hiddenIn) ??
          (emptiesWrapper ? null : viewMove(viewAhead(placement.id, parentRow.placement.parentId), placement))
        const live = divRef.current ? { blockId: item.block.id, content: serializeEditorDOM(divRef.current) } : undefined
        if (made !== null && editAtKey({ label: 'shift-tab', ...made, primaryBlockId: item.block.id, ...(live ? { live } : {}) })) {
          // Same reasoning as handleTab: block remounts under new parent.
          ctx.forcePendingFocus(item.block.id, caretCol)
          return
        }
      }
      // Find where the current parent sits in the grandparent's children list
      // so we can insert this block immediately after it.
      const grandparentChildren = await localDataService.getChildren(grandparentBlockId)
      const parentIdx = grandparentChildren.findIndex((c) => c.block.id === parentBlockId)
      const parentEntry = grandparentChildren[parentIdx]
      const nextAfterParent = grandparentChildren[parentIdx + 1]
      const newPosition = generateKeyBetween(
        parentEntry?.placement.position ?? null,
        nextAfterParent?.placement.position ?? null,
      )
      await historyStore.batch('shift-tab', async () => {
        await recordMovePlacement(
          rowKey,
          parentBlockId,
          placement.position,
          grandparentBlockId,
          newPosition,
        )
        await maybeCollapseWrapper(parentBlockId, parentPlacementId, grandparentBlockId, bump)
      }, item.block.id)
      // Same reasoning as handleTab: block remounts under new parent.
      ctx.forcePendingFocus(item.block.id, caretCol)
      bump()
    } catch {
      // Refused by the main process (Template content stays in Template, a
      // definition stays in Properties): the bell.
      ringBell()
    } finally {
      // Same deferred reset as handleTab — see comment there.
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [rowKey, item, siblings, grandparentBlockId, parentBlockId, parentPlacementId, parentIsCalendarBlock, ctx, bump, decoration.structural, atKeyRow, shownList, unwrapAhead, wrapperStays, viewAhead, configRow, ringBell])

  // Keep the ref in sync so handleEnterEmpty always calls the latest handleShiftTab.
  shiftTabRef.current = handleShiftTab

  // A4: Cmd/Ctrl+↑ — swap with previous sibling. No-op at first sibling
  // — the block stays at its nesting level (Workflowy semantics).
  const handleMoveUp = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    // No placement, or a listing row (not a tree position; a key cell in the
    // Properties table lists a definition placed in the anchor): no move
    // here, the bell (your third look, 2026-10-09).
    if (placement === null || !decoration.structural) { ringBell(); return }
    if (isProcessing.current) return
    // Past the row drawn above, stepping over any drawn elsewhere or hidden.
    const above = swapNeighbours({ ...item, placement }, siblings, 'up', drawnSiblings)
    if (above === null) { ringBell(); return } // first row drawn here — nowhere to move at this level
    // The Library keeps its pages in the order they were made (EA12).
    if (parentBlockId === LIBRARY_BLOCK_ID) { ringBell(); return }
    // At the key, from what the window shows (P4): above the row above.
    const up = atKeyRow ? swapEdit({ ...item, placement }, siblings, 'up', hiddenIn, drawnSiblings) : null
    if (up !== null && editAtKey({ label: 'move-up', ...up, primaryBlockId: item.block.id })) {
      ctx.forcePendingFocus(item.block.id)
      return
    }
    // A sorted list can't show the move: it asks to turn the sort off.
    if (item.view?.sorted === true && !(await moveIntoSortedList(parentBlockId))) return
    isProcessing.current = true
    try {
      const newPos = generateKeyBetween(
        above.low?.placement.position ?? null,
        above.high?.placement.position ?? null,
      )
      await recordMovePlacement(
        rowKey,
        parentBlockId,
        placement.position,
        parentBlockId,
        newPos,
      )
      ctx.forcePendingFocus(item.block.id)
      bump()
    } catch {
      ringBell() // refused by the main process
    } finally {
      isProcessing.current = false
    }
  }, [siblings, drawnSiblings, rowKey, item, parentBlockId, ctx, bump, decoration.structural, atKeyRow, ringBell])

  // A4: Cmd/Ctrl+↓ — swap with next sibling. No-op at last sibling.
  const handleMoveDown = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null || !decoration.structural) { ringBell(); return } // see handleMoveUp
    if (isProcessing.current) return
    // Past the row drawn below, stepping over any drawn elsewhere or hidden.
    const below = swapNeighbours({ ...item, placement }, siblings, 'down', drawnSiblings)
    if (below === null) { ringBell(); return } // last row drawn here — nowhere to move at this level
    if (parentBlockId === LIBRARY_BLOCK_ID) { ringBell(); return } // see handleMoveUp
    // At the key, from what the window shows (P4): below the row below.
    const down = atKeyRow ? swapEdit({ ...item, placement }, siblings, 'down', hiddenIn, drawnSiblings) : null
    if (down !== null && editAtKey({ label: 'move-down', ...down, primaryBlockId: item.block.id })) {
      ctx.forcePendingFocus(item.block.id)
      return
    }
    if (item.view?.sorted === true && !(await moveIntoSortedList(parentBlockId))) return
    isProcessing.current = true
    try {
      const newPos = generateKeyBetween(
        below.low?.placement.position ?? null,
        below.high?.placement.position ?? null,
      )
      await recordMovePlacement(
        rowKey,
        parentBlockId,
        placement.position,
        parentBlockId,
        newPos,
      )
      ctx.forcePendingFocus(item.block.id)
      bump()
    } catch {
      ringBell() // refused by the main process
    } finally {
      isProcessing.current = false
    }
  }, [siblings, drawnSiblings, rowKey, item, parentBlockId, ctx, bump, decoration.structural, atKeyRow, ringBell])

  const { deleteRendering, confirmDialog: tagDeleteDialog } = useDeleteRendering()
  const handleDeleteBlock = useCallback(async () => {
    // A property value has no placement, and every structural operation
    // below is expressed in placement terms. `decoration.structural` is
    // false for such a row so these are unreachable there; the guard says
    // so to the compiler.
    const placement = item.placement
    if (placement === null) return
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isProcessing.current) return
    isProcessing.current = true
    try {
      const prevInfo = ctx.getPrevEditorInfo(item.block.id)
      const outcome = await deleteRendering({
        blockId: item.block.id,
        content: item.block.content,
        placement: { ...placement, id: rowKey },
        parentBlockId,
        parentPlacementId,
        grandparentBlockId,
      })
      // The row above takes the caret at its end, as it does when Backspace
      // removes an empty row. Focus alone put it at the start, so the next
      // Backspace merged that row into the one before it.
      if (outcome === 'deleted' && prevInfo) {
        requestAnimationFrame(() => {
          prevInfo.el.focus()
          setCursorAtEnd(prevInfo.el)
        })
      }
    } finally {
      isProcessing.current = false
    }
  }, [item.block.id, item.block.content, rowKey, item.placement, parentBlockId, parentPlacementId, grandparentBlockId, ctx, deleteRendering])

  // "Remove this rendering". On a tree row that detaches the placement or
  // trashes the block; a value row removes the VALUE and leaves the block it
  // points at. Feeds the context menu, Cmd/Ctrl+Backspace in the editor, and
  // the pill's two-step detach — all three were separate spellings of the
  // same intention, and a surface should only have to redefine it once.
  const onDeleteRow = rowGestures?.onDelete ?? handleDeleteBlock

  // Handed to whichever gestures the surface owns, so a wrapper never
  // re-fetches what this row has already loaded. A ref because the editor
  // callbacks below are memoized and would otherwise close over a stale
  // snapshot; it is refreshed during render, before any of them can fire.
  const rowContextRef = useRef<RowContext>({
    children,
    hasChildren,
    collapsed,
    tags,
    content: item.block.content,
    mentionActive: false,
    tagActive: false,
  })

  // A surface that owns a gesture wins; otherwise it means what it means in
  // the tree. Each is spelled once and handed to all three places a row can
  // take keys from — the editor, the pill hook and `PillWidget` — because a
  // value row at rest is a pill, and a pill that skipped the surface's
  // gestures fell through to tree handlers that no-op without a placement.
  // A row that lists its block somewhere other than its place in the tree
  // (a search result, a References entry) and brings no gestures of its
  // own: Enter, a merge, Tab or a move would act on the block's real place,
  // or write a row nothing shows. The search node's results did all four.
  const listingOnly = !decoration.structural && rowGestures === undefined
  const refuseGesture = () => ringBell()
  const onEnterRow = rowGestures?.onEnter
    ? (head: string, tail: string) => rowGestures.onEnter!(head, tail, rowContextRef.current)
    : handleEnter
  const onMoveUpRow = rowGestures?.onMoveUp ?? handleMoveUp
  const onMoveDownRow = rowGestures?.onMoveDown ?? handleMoveDown
  const onShiftEnterRow = rowGestures?.onShiftEnter
    ? () => rowGestures.onShiftEnter!(rowContextRef.current)
    : handleShiftEnter
  // On a pill the new child's row mounts a few frames after the key, and the
  // pill keeps the keyboard till then: keys typed meanwhile wait for the
  // child's editor (\`lib/held-keys.ts\`), where they made the pill's row a
  // wrapper around it (TASKS.md, Outliner, 2026-10-18).
  const onPillShiftEnter = useCallback(() => {
    void typeHeldKeysInto(
      (editor) => editor.dataset.blockId !== undefined && editor.dataset.blockId !== item.block.id,
      async () => { await onShiftEnterRow() },
    )
  }, [onShiftEnterRow, item.block.id])

  // A code block's colours, language and editor shape (C3).
  const codeLanguage = useCodeBlock(divRef, isCodeKind, codeHeader, codeSource.content)
  // A plain row in the tree can become one by typing ```.
  const canBecomeCode =
    item.placement !== null &&
    decoration.editors &&
    decoration.contentCell === null &&
    (item.block.kind ?? null) === null &&
    !PROTECTED_IDS.has(item.block.id) &&
    !isTagBlock &&
    !isPropertyDefinition

  const {
    nameTaken,
    handleKeyDown,
    handleInput,
    handleBeforeInput,
    handleFocus,
    handleEditorBlur,
    handlePaste,
    handleFilePaste,
    handleCopy,
    handleCut,
    mentionQuery,
    mentionAnchor,
    insertMention,
    ignoreMention,
    tagQuery,
    tagWordStart,
    tagAnchor,
    applyTag,
    slashQuery,
    slashAnchor,
    removeSlashQuery,
    selectionMention,
    insertSelectionMention,
    linkSelectionToAddress,
    unlinkSelectionMention,
    closeSelectionMention,
  } = useBlockEditor({
    blockId: item.block.id,
    initialContent: isTagBlock ? displayTagName(item.block.content) : item.block.content,
    divRef,
    // A tag row draws its display name; text a write elsewhere gives the
    // editor is drawn the same way, and taken as the name the row had at focus.
    shownText: isTagBlock ? displayTagName : undefined,
    onTextTaken: (text) => { nameAtFocusRef.current = text },
    // Tab, Shift+Tab and the two merges are deliberately NOT overridable:
    // there is no sensible field-level reading of "join this value to the
    // one above", and the tree versions already no-op without a placement.
    // A listing row with no gestures of its own refuses them all, with the
    // bell: `singleRow` takes Enter and pastes lines as text.
    onEnter: onEnterRow,
    holdSplitTail: rowGestures?.onEnter === undefined,
    onEnterEmpty: rowGestures?.onEnterEmpty ?? handleEnterEmpty,
    onShiftEnter: onShiftEnterRow,
    onAltEnter: () => openNoteRef.current(),
    onBackspaceEmpty: rowGestures?.onBackspaceEmpty ?? (listingOnly ? refuseGesture : handleBackspaceEmpty),
    onMergeWithPrev: listingOnly ? refuseGesture : handleMergeWithPrev,
    onMergeWithNext: listingOnly ? refuseGesture : handleMergeWithNext,
    onTab: listingOnly ? refuseGesture : handleTab,
    onShiftTab: listingOnly ? refuseGesture : handleShiftTab,
    onMoveUp: listingOnly ? refuseGesture : onMoveUpRow,
    onMoveDown: listingOnly ? refuseGesture : onMoveDownRow,
    onMultiLinePaste: handleMultiLinePaste,
    // Rows go where a row can be typed: not at the Library's top, not in a
    // listing, not where the row has no place in the tree.
    onRowsPaste: atLibraryTop || listingOnly || !decoration.structural ? undefined : handleRowsPaste,
    onDuplicate: atLibraryTop || listingOnly || !decoration.structural ? undefined : handleDuplicate,
    singleRow: atLibraryTop || listingOnly,
    onToggleTask: taskActions.cmdEnter,
    onTaskPrefix: taskable && taskState === null ? taskActions.typedPrefix : undefined,
    onSearchPrefix: !PROTECTED_IDS.has(item.block.id) && !isSearchKind
      ? async () => {
          await historyStore.batch('search-prefix', async () => {
            await localDataService.setBlockKind(item.block.id, 'search')
            await localDataService.setSearchQuery(item.block.id, { filter: null })
            // The title stays empty: the editor draws UNTITLED_SEARCH_LABEL
            // in grey until the first key replaces it. The `?` was stripped
            // from the DOM on input; the store still holds it until this.
            await localDataService.updateBlock(item.block.id, '', null)
          }, item.block.id)
          // Force the row open so the SearchSetupPanel below it actually
          // renders without a click — pairs with the `searchpanel:` key
          // prefix that opens the panel itself by default.
          ensureExpanded(rowKey)
          bump()
        }
      : undefined,
    // Cmd+Shift+Backspace inside the editor → "delete this instance".
    // Reuses the same smart detach-or-trash logic as the right-click menu
    // and marquee Delete (handleDeleteBlock), so undo + focus restoration
    // are identical.
    onDeleteInstance: onDeleteRow,
    code: isCodeKind,
    codeLanguage: codeLanguage.id,
    // Cmd+Enter leaves a code block for a new row after it, as Enter at the
    // end of any row makes one.
    onCodeExit: () => {
      const code = divRef.current ? serializeEditorDOM(divRef.current) : ''
      if (rowGestures?.onEnter) rowGestures.onEnter(code, '', rowContextRef.current)
      else void handleEnter(code, '', { below: true })
    },
    onCodeEmptyBackspace: () => {
      void unmakeEmptyCode(item.block.id).then(() => bump())
    },
    onCodePrefix: canBecomeCode
      ? async () => {
          await codeFromPrefix(item.block.id)
          bump()
        }
      : undefined,
    mentions: decoration.mentions,
    // A row of an outline: a paste that fills it marks it pasted (F6).
    origin: item.placement !== null ? (item.facts?.origin ?? null) : undefined,
  })

  useAutoRenamePills(divRef, item.block.id)


  // Selection-mention: separate search filter from the locked label so the
  // user can refine the suggestion list without changing what the pill says.
  const [selectionSearchQuery, setSelectionSearchQuery] = useState('')
  const [selectedSelectionMentionIndex, setSelectedSelectionMentionIndex] = useState(0)
  // A selection inside a web link opens on the link's address.
  useEffect(() => {
    if (selectionMention === null) {
      setSelectionSearchQuery('')
      setSelectedSelectionMentionIndex(0)
    } else if (selectionMention.href !== undefined) {
      setSelectionSearchQuery(selectionMention.href)
    }
  }, [selectionMention])
  // A web address typed or pasted in the search is a link to it, not a search.
  const selectionAddress = selectionMention === null ? null : asWebAddress(selectionSearchQuery)
  const selectionEffectiveQuery =
    selectionMention === null || selectionAddress !== null
      ? null
      : (selectionSearchQuery.trim() || selectionMention.label)
  const selectionMentionResults = useSearchBlocks(selectionEffectiveQuery, item.block.id)
  useEffect(() => {
    // The first row found as typed; none when every row was found by what was
    // typed may have meant (S5): Enter then makes the node, as with no row.
    setSelectedSelectionMentionIndex(firstActive(selectionMentionResults.map((r) => ({ near: r.near !== undefined }))))
  }, [selectionMentionResults])

  const createAndSelectionMention = useCallback(async () => {
    if (selectionMention === null) return
    const label = selectionMention.label
    // A link target with no place: the Library files it (O7). It goes with
    // the mention on undo, a part of the typing that made it: attached once
    // the pill is in, when the row has its focus back from the popup.
    const newBlock = await rawLocalDataService.createLinkTarget(label)
    insertSelectionMention(newBlock.block.id, label)
    attachToTextEdit(item.block.id, { kind: 'createBlock', blockId: newBlock.block.id })
  }, [item.block.id, selectionMention, insertSelectionMention])

  const onSelectSelectionMention = useCallback(
    (id: string) => {
      if (selectionMention === null) return
      insertSelectionMention(id, selectionMention.label)
    },
    [selectionMention, insertSelectionMention],
  )

  // A tag that leaves a required field empty opens this row and sends the
  // caret to the field (Stage 6). Only where the row shows the block's
  // Properties: elsewhere there is no field to send it to.
  const { promptAfterTag, openAfterTag } = useRequiredFieldPrompt()
  const promptRequired = useCallback((tag: string | null) => {
    if (tag === null || !decoration.belowSlots.includes('properties')) return
    void promptAfterTag(item.block.id, tag, {
      collapseKey: effectiveCollapseKey,
      placementId: item.placement?.id,
    })
  }, [promptAfterTag, decoration.belowSlots, item.block.id, effectiveCollapseKey, item.placement?.id])

  // The tag input gives the caret back to the row it was opened for as it
  // closes by a key or a pick: with nothing focused, typing went nowhere, and
  // quick capture's draft took no more keys (2026-10-11). A selection keeps
  // its rows selected; a click away leaves the focus where it went.
  const giveCaretBackFromTagInput = useCallback(() => {
    const targets = tagInputTargetIds
    if (targets !== null && targets.length > 1) return
    ctx.requestFocus(item.block.id)
  }, [tagInputTargetIds, ctx, item.block.id])

  const applyTagInputResult = useCallback((tag: string) => {
    const targets = tagInputTargetIds
    // Several blocks (a selection), or one that is not this row's own block
    // (the target of a link-only row, see `openTagInputOnPillTarget`).
    if (targets && (targets.length > 1 || targets[0] !== item.block.id)) {
      void historyStore
        .batch('multi-add-tag', async () => {
          for (const id of targets) {
            await localDataService.addTag(id, tag)
          }
        }, targets[0] ?? null)
        .then(() => {
          bump()
          // A selection opens the rows a required field is missing on, and
          // leaves the caret. A link's target is not under this row: nothing.
          if (targets.length > 1) void openAfterTag(selectedPlacementRows(ctx.rows, targets, selectedIds), tag)
        })
    } else {
      void addTag(tag).then(promptRequired)
    }
    giveCaretBackFromTagInput()
    closeTagInput()
  }, [addTag, tagInputTargetIds, bump, item.block.id, closeTagInput, openAfterTag, selectedIds, promptRequired, giveCaretBackFromTagInput])

  const applyTagAndAdd = useCallback(async (tag: string) => {
    isProcessing.current = true
    try {
      applyTag(tag)
      // Text typed before the `#` is a step of its own, before the tag's.
      flushTextEdit()
      // With the query gone, a row that is only a link stands for its target
      // (a mention just made): the tag goes there, as `#` on a pill does.
      // Removing the query fires no input event, so the row re-reads itself.
      rereadRowRef.current()
      const link = divRef.current ? parseSoleLink(serializeEditorDOM(divRef.current)) : null
      if (link != null && link.id !== item.block.id) {
        await historyStore.batch('add-tag-to-link-target', () => localDataService.addTag(link.id, tag), link.id)
        bump()
        return
      }
      promptRequired(await addTag(tag))
    } finally {
      requestAnimationFrame(() => { isProcessing.current = false })
    }
  }, [applyTag, addTag, promptRequired, item.block.id, bump])

  const createTagFromQuery = useCallback(() => {
    if (tagQuery === null) return
    const tag = canonicalTagName(tagQuery)
    if (!tag) return
    void applyTagAndAdd(tag)
  }, [tagQuery, applyTagAndAdd])

  // A mention goes in with no input event, so the row re-reads itself: a
  // value cell's list went on filtering on the `@query` it replaced.
  const insertMentionAndReread = useCallback((id: string, label: string) => {
    insertMention(id, label)
    rereadRowRef.current()
  }, [insertMention])

  const createAndMentionBlock = useCallback(async () => {
    if (mentionQuery === null) return
    // The name typed, without the whitespace around it, which stays text.
    const label = mentionQuery.trim() || 'Untitled'
    // A link target with no place: the Library files it (O7). It goes with
    // the mention on undo, a part of the typing that made it.
    const newBlock = await rawLocalDataService.createLinkTarget(label)
    insertMentionAndReread(newBlock.block.id, label)
    attachToTextEdit(item.block.id, { kind: 'createBlock', blockId: newBlock.block.id })
  }, [item.block.id, mentionQuery, insertMentionAndReread])

  // Tag and mention popups: results, selection and key capture, shared with
  // the value cell through `useMentionTagPopups`. What is left here is the
  // composition — popups first, then the editor's own keys.
  const {
    mentionResults,
    pickMention,
    slashResults,
    selectedSlashIndex,
    pickSlash,
    selectedMentionIndex,
    setSelectedMentionIndex,
    tagResults,
    selectedTagIndex,
    setSelectedTagIndex,
    handlePopupKeys,
  } = useMentionTagPopups({
    blockId: item.block.id,
    ...(fieldHolderId !== undefined ? { alsoLeaveOut: fieldHolderId } : {}),
    mentionQuery,
    tagQuery,
    tagWordStart,
    insertMention: insertMentionAndReread,
    applyTagAndAdd,
    createTagFromQuery,
    createAndMentionBlock,
    slashQuery,
    removeSlashQuery,
  })

  const handleKeyDownWithMention = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      // The mention and tag popups first, then the surface's own, then the
      // editor. A property value's saved-value suggestions sat exactly here
      // before the fold: behind an open mention list, ahead of plain typing.
      if (fieldPickerEnabled && e.key === 'Escape') fieldPicker.dismiss()
      if (handlePopupKeys(e)) return
      if (rowGestures?.onEditorKeyDown?.(e, rowContextRef.current)) return
      if (fieldPickerEnabled && fieldPicker.onKeyDown(e, rowContextRef.current)) return
      handleKeyDown(e)
    },
    [rowGestures, handlePopupKeys, handleKeyDown, fieldPickerEnabled, fieldPicker],
  )

  // Empty block auto-trash on blur. Inline-link pills are already in the DOM
  // (useBlockEditor mounted them and they survive focus/blur), so there's no
  // re-rendering to do here.
  // Pill mode: blocks with multiple renderings (other placements or
  // Pill mode: blocks with multiple renderings (other placements or
  // property-value refs) render their content as a non-editable pill
  // instead of an editable text field. Edits to a clone's content
  // propagate to every rendering, so we require an explicit double-click
  // gesture to enter edit mode. Informational rows already render in a
  // decoration-cleared mode (e.g. references panel) — no extra chrome.
  // `asClonePill` forces pill rendering for contexts where the host
  // semantically treats this rendering as a clone (property-table key
  // cells), independent of the actual rendering count. Bullet shape
  // and detach routing are forced to match below.
  // A row draws as a clone (pill, diamond bullet) when the clone rule says
  // it is one, the rule its Tab and Shift+Enter follow
  // (docs/plans/library-home-clones.md, D4): a place outside the Library of
  // a node with two or more such places. A value cell has no placement and
  // keeps the count.
  // A value's cell has no placement: beside it the diamond marks a node held
  // elsewhere, two or more places counted with this one, its Library entry
  // and pins left out (docs/plans/exact-clones.md, your answer of
  // 2026-11-19). Antoine de Saint-Exupéry, named in one field, goes round.
  const isCloneRendering = item.placement ? liveIsClone : livePlaceCount > 1
  // A quote block is a pill too (MD2b), and works as a clone pill does
  // (TASKS.md, Outliner, your answers of 2026-10-18; spec §7.4): a click
  // beside it puts the caret there, Enter makes a sibling on the caret's
  // side, a double-click edits the passage, Shift+Enter makes its first
  // child, two Backspaces delete it, and typing beside it makes the row a
  // new block holding the link and the typed text, the clipping filed in
  // the Library with its rows and its PDF.
  const isPill = asClonePill || (isCloneRendering && decoration.pillable) || isQuoteKind
  // The badge shows every counted place but this one. A Library entry isn't
  // counted (library-home-clones.md, D3), so on a row in the Library every
  // counted place is another one.
  const badgeCount = item.placement?.parentId === LIBRARY_BLOCK_ID ? liveReferenceCount + 1 : liveReferenceCount

  // `#` on a row that is nothing but a pill tags the block the pill stands
  // for: a clone row's block IS the original, a link-only row points at it.
  // Reifying first would tag a fresh wrapper instead, and the row would stop
  // being a clone — the opposite of what the user asked for.
  const openTagInputOnPillTarget = useCallback(() => {
    const target = isPill ? item.block.id : parseSoleLink(item.block.content)?.id
    if (!target) return
    setTagInputTargetIds([target])
    setTagInputInline(true)
    setTagInputOpen(true)
  }, [isPill, item.block.id, item.block.content])

  // Reify-on-type: outline-row-specific implementation of the gesture the
  // pill hook delegates to us. Creates a wrapper block via
  // `reify_placement_to_wrapper`, seeds it with the typed character at
  // the correct side, then bumps the data version so the new wrapper row
  // mounts in this slot. Single history batch so undo reverses both the
  // reify and the character write in one step.
  const handleReifyOnType = useCallback(
    async (char: string, side: 'left' | 'right') => {
      const insertBeforePill = side === 'left'
      await historyStore.batch('reify-on-type', async () => {
        const wrapper = await recordReifyPlacementToWrapper(
          rowKey,
          item.block.id,
        )
        // Write the wrapper's canonical content with the typed char in
        // its correct position BEFORE the bump so the new row mounts
        // with the character already there. Two reasons we don't try
        // to execCommand into the post-mount editor:
        //   (a) the timing is brittle — the editor's seed effect runs
        //       after React's commit, but execCommand wants focus + a
        //       valid selection, which may not yet exist.
        //   (b) without the character, the wrapper's content is just
        //       `[[id:UUID][label]]` (a sole link), and handleBlur's
        //       auto-convert-to-clone would collapse the wrapper back
        //       into a placement of the original block on the very
        //       next blur.
        // localDataService (recorded) so the typed-char write enters
        // the same history batch as the reify — single undo step for
        // the whole "I typed a character on a clone" gesture.
        //
        // A separating space detaches the typed char from the pill —
        // matching the property-value reify and the user's spec ("typed
        // text keeps that space"). Prepend: `x [link]` (caret after the
        // char, offset 1). Append: `[link] x` (caret at end).
        const wrapperContent = reifiedPillContent(char, wrapper.block.content, side)
        await localDataService.updateBlock(wrapper.block.id, wrapperContent, null)
        bump()
        // Append: caret at end (after the typed char). Prepend: caret at
        // offset 1, right after the typed char and before the space.
        // Passing col through requestFocus folds the caret placement into
        // the registered focusFn that fires at mount time — eliminates the
        // race where typing the next character lands at end because the
        // editor isn't queryable yet via the old double-rAF + querySelector.
        ctx.requestFocus(wrapper.block.id, insertBeforePill ? 1 : undefined)
      }, item.block.id)
    },
    [rowKey, item.block.id, parentBlockId, bump, ctx],
  )
  // A value reifies by rebinding the VALUE; the tree version above retargets
  // a placement, which a value row does not have.
  //
  // Either way the pill that took the first key is on its way out, so the
  // keys that follow are held for the wrapper's editor (see held-keys.ts). It
  // must be a different block's editor: while the swap settles, the row can
  // briefly render the original block as plain text, and typing there would
  // rename it everywhere it shows.
  const reifyInFlight = useRef(false)
  const onReifyOnTypeRow = useCallback(
    async (char: string, side: 'left' | 'right') => {
      if (reifyInFlight.current) return
      reifyInFlight.current = true
      try {
        await typeHeldKeysInto(
          (editor) => editor.dataset.blockId !== undefined && editor.dataset.blockId !== item.block.id,
          async () => {
            await (rowGestures?.onReifyOnType
              ? rowGestures.onReifyOnType(char, side, rowContextRef.current)
              : handleReifyOnType(char, side))
          },
        )
      } finally {
        reifyInFlight.current = false
      }
    },
    [rowGestures, handleReifyOnType, item.block.id],
  )

  const liveBlockContent = liveBlock?.content ?? item.block.content

  // The block's note (O6), under the row's text. Alt+Enter or the menu opens
  // an empty one; it stays shown while it holds text, and goes when focus
  // leaves it empty.
  // Once the block has been fetched it is the answer, and a block with no
  // note carries no `note` field. Falling back to the list's copy then kept a
  // note that was loaded with the list and later emptied: the editor stayed,
  // blank, until the parent refetched its children.
  const blockNote = liveBlock !== undefined && liveBlock !== null ? (liveBlock.note ?? '') : (item.block.note ?? '')
  noteRef.current = blockNote
  const note = useNoteSlot(blockNote, decoration.notes)
  const openNote = note.openNote
  openNoteRef.current = openNote
  // Enter in the note: a new row where Enter at the end of the row's text
  // puts one. An empty row's text can't say "at the end" (Enter at offset 0
  // makes the row above), so that one gets its sibling below directly.
  const handleNoteEnter = useCallback(async () => {
    if (atLibraryTop) { ringBell(); return }
    if (liveBlockContent !== '') {
      await onEnterRow(liveBlockContent, '')
      return
    }
    // A field's own row under Values makes no sibling (see handleEnter).
    if ((item.block.kind === 'search' || item.block.kind === OPTIONS_KIND) && divRef.current?.closest('.settings-row-children') != null) { ringBell(); return }
    const placement = item.placement
    if (placement === null) return
    const next = siblings[selfIndex + 1]
    const created = await historyStore.batch('note-enter', async () => {
      const row = await localDataService.createBlock(
        '',
        null,
        parentBlockId,
        generateKeyBetween(placement.position, next?.placement.position ?? null),
      )
      // Enter on a task makes another task, from its note too (O8).
      if (taskState !== null) await recordSetTaskState(row.block.id, null, 'todo')
      return row
    })
    bump()
    ctx.requestFocus(created.block.id)
  }, [liveBlockContent, onEnterRow, item.placement, siblings, selfIndex, parentBlockId, bump, ctx, taskState, ringBell])
  const noteSlot = note.show ? (
    <BlockNote
      blockId={item.block.id}
      note={blockNote}
      focusRequest={note.focusRequest}
      onEmptied={note.onEmptied}
      onEnter={() => { void handleNoteEnter() }}
      onFocusChange={note.onFocusChange}
    />
  ) : undefined
  // Attachments (A2, docs/plans/attachments.md). Every image link is a
  // chip in the text, a sole one included — the chip stays on top, so any
  // image row collapses down to it — and its figure draws below, toggled by
  // clicking the chip. A figure starts closed, opens as its file lands (a
  // paste, a drop, Attach; below, and at the sites that make a new row),
  // and each placement remembers what you set, in the collapse store, per
  // view and out of the file (review, 2026-10-09; before, a sole image's
  // opened by default and the state lived per mount, "ephemeral like a
  // portal peek"). A figure's menu opens the lightbox or removes the link.
  const figureKey = useCallback((path: string) => `figure:${rowKey}:${path}`, [rowKey])
  // The figures follow the EDITOR, the row's authority while mounted: a
  // chip landed by a drop or Attach writes the DOM and the store, and
  // nothing bumps `block:` topics for the editor's own saves — so a row
  // that holds links keeps the editor's serialization here, and lets the
  // store's copy reclaim it when it catches up. Null means "read the
  // store"; rows with no links never set it, so typing pays nothing.
  const [editorLiveContent, setEditorLiveContent] = useState<string | null>(null)
  useEffect(() => {
    setEditorLiveContent(null)
  }, [liveBlockContent])
  // A mention of a file node reads as its file, so its figure shows as
  // every other place of the file does (docs/plans/clones-pills-links.md).
  const attachmentsContent = withFileNodes(editorLiveContent ?? liveBlockContent)
  // A web link's card stands among the row's figures, the link alone on the
  // row or amid its text: closed until its toolbar shows it, or opened as
  // the link lands while Settings › Previews adds previews automatically;
  // kept per view by its row and address, as a figure's open is, so it stays
  // as text is typed around the link (docs/plans/web-link-pill.md, your
  // answers of 2026-11-17).
  const linkCardKey = useCallback((href: string) => `linkcard:${rowKey}:${href}`, [rowKey])
  const rowLinks = useMemo(() => rowPreviewItems(attachmentsContent).flatMap((i) => (i.kind === 'link' ? [i.href] : [])), [attachmentsContent])
  // Its figures' and cards' keys, read as it renders: one toggled renders this row (EA6).
  const figuresShown = useCollapsedKeys([
    ...fileLinksIn(attachmentsContent).filter(f => hasFigure(f.path)).map(f => figureKey(f.path)),
    ...rowLinks.map(linkCardKey),
  ])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const figureOpen = useCallback((path: string) => !isCollapsedKey(figureKey(path)), [isCollapsedKey, figureKey, figuresShown])
  const soleFile = parseSoleFileLink(attachmentsContent)
  const soleImage = soleFile !== null && hasFigure(soleFile.path) ? soleFile : null // an image, a PDF, audio or video (MD1)
  const toggleChip = useCallback((path: string) => toggleCollapsedKey(figureKey(path)), [toggleCollapsedKey, figureKey])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const linkCardOpen = useCallback((href: string) => !isCollapsedKey(linkCardKey(href)), [isCollapsedKey, linkCardKey, figuresShown])
  const toggleLinkCard = useCallback((href: string) => toggleCollapsedKey(linkCardKey(href)), [toggleCollapsedKey, linkCardKey])
  // Previews added automatically (Settings › Previews, off until turned on,
  // and each site's switch): a link that lands in the row opens its card.
  // A pasted one at once, as a pasted file opens its figure: the addresses
  // the row holds against the ones it held, within a moment of a paste into
  // it. A typed one once the row is left (`addPreviewsOnLeave`), never while
  // it is typed. A card that is open stays whatever the setting says.
  const openAutomatically = useCallback(
    (href: string) => {
      if (previewsAuto(previewsNow(), previewSiteOf(href))) ensureExpanded(linkCardKey(href))
    },
    [ensureExpanded, linkCardKey],
  )
  const pastedAt = useRef(0)
  const heldLinksRef = useRef<Set<string> | null>(null)
  useEffect(() => {
    const now = new Set(rowLinks)
    const before = heldLinksRef.current
    heldLinksRef.current = now
    if (before === null || Date.now() - pastedAt.current > 2000) return
    for (const href of now) if (!before.has(href)) openAutomatically(href)
  }, [rowLinks, openAutomatically])
  /** The addresses the row gained since it took the focus, as it is left. */
  const addPreviewsOnLeave = (from: string | null) => {
    const el = divRef.current
    if (from === null || el === null) return
    const before = new Set(rowPreviewItems(from).flatMap((i) => (i.kind === 'link' ? [i.href] : [])))
    for (const item of rowPreviewItems(serializeEditorDOM(el))) if (item.kind === 'link' && !before.has(item.href)) openAutomatically(item.href)
  }
  // A figure opens as its file lands here while the row is mounted (a
  // paste, a drop, Attach, an image or a PDF alike): the figure paths the
  // row holds against the ones it held. A rename keeps the count, so it
  // opens nothing (its state follows the file below).
  const heldFiguresRef = useRef<Set<string> | null>(null)
  useEffect(() => {
    const now = new Set(fileLinksIn(attachmentsContent).filter(f => hasFigure(f.path)).map(f => f.path))
    const before = heldFiguresRef.current
    heldFiguresRef.current = now
    if (before === null || now.size <= before.size) return
    for (const path of now) if (!before.has(path)) ensureExpanded(figureKey(path))
  }, [attachmentsContent, ensureExpanded, figureKey])
  // The lightbox, or the PDF viewer (MD2): opened from a figure on this row,
  // or from a clipping's page mark, at its place with its passage.
  const [lightbox, setLightbox] = useState<{
    path: string
    label: string
    hostId: string
    place?: NoterPlace | undefined
    passage?: string | undefined
  } | null>(null)
  // A chip selects the way a pill does: arrows against it, two-step
  // delete, and the expanding click (the user's notes, 2026-10-04).
  // `removeLink` is defined below with the other figure actions; the ref
  // bridges the declaration order.
  const removeLinkRef = useRef<(path: string) => void>(() => {})
  const activateChipRef = useRef<(chip: HTMLElement) => void>(() => {})
  // A web link's pill selects as a chip does, its toolbar showing while it
  // is selected (docs/plans/web-link-pill.md).
  const [linkPill, setLinkPill] = useState<HTMLElement | null>(null)
  const { handleChipKeyDown, handleChipClipboard, selectChip, clearChipSelection } = useChipSelection({
    divRef,
    onRemove: chip => {
      if (!isWebPill(chip)) {
        if (chip.dataset['filePath']) removeLinkRef.current(chip.dataset['filePath'])
        return
      }
      const el = divRef.current
      if (!el || !el.contains(chip)) return
      removeAtomFromEditor(chip)
      ensureTrailingTextNode(el)
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContent' }))
    },
    onActivate: chip => activateChipRef.current(chip),
    // A press shows the toolbar (below), an arrow against the pill selects
    // it alone; any other selection, or none, takes the toolbar away.
    onSelect: () => setLinkPill(null),
  })
  // A chip's single click waits out the double-click window (the collapse
  // gesture's own grace), so a rename never flickers the figure. The wait
  // belongs to ONE chip: a click on another flushes it at once, so two
  // quick clicks open two figures.
  const chipClickPending = useRef<{ path: string; timer: ReturnType<typeof setTimeout>; fire: () => void } | null>(null)
  const settleChipClick = useCallback((forPath: string | null) => {
    const pending = chipClickPending.current
    if (!pending) return
    clearTimeout(pending.timer)
    chipClickPending.current = null
    if (pending.path !== forPath) pending.fire()
  }, [])
  // Enter on the selected chip is the click (useChipSelection): an image
  // toggles its figure — collapsed means deselected, the click's own rule —
  // and any other file opens in its OS app. A pending click on the same
  // chip clears without firing first, so click-then-Enter toggles once.
  activateChipRef.current = (chip: HTMLElement) => {
    // Enter on a web link's pill opens Edit link (docs/plans/web-link-pill.md).
    if (isWebPill(chip)) {
      clearChipSelection()
      setWebLabelAnchor(chip)
      return
    }
    const path = chip.dataset['filePath']
    if (!path || chip.dataset['renaming'] === 'true') return
    settleChipClick(path)
    if (hasFigure(path)) {
      const wasOpen = figureOpen(path)
      toggleChip(path)
      if (wasOpen) clearChipSelection()
    } else {
      void localDataService.openAsset(path)
    }
  }
  // A renamed file: the main process moved its links, this row's among them
  // (docs/plans/clones-pills-links.md); carry the per-path toggle to the new
  // path.
  const onChipRenamed = useCallback(
    (renamed: ChipRenameResult | null) => {
      if (renamed === null) return
      // The figure's state follows the file to its new path.
      if (figureOpen(renamed.from)) {
        toggleCollapsedKey(figureKey(renamed.from))
        ensureExpanded(figureKey(renamed.to))
      }
    },
    [figureOpen, figureKey, toggleCollapsedKey, ensureExpanded],
  )
  const renameChip = useCallback(
    (chip: HTMLElement) => {
      settleChipClick(chip.dataset['filePath'] ?? null)
      clearChipSelection()
      beginChipRename(chip, onChipRenamed)
    },
    [onChipRenamed, clearChipSelection, settleChipClick],
  )

  // A clone of a file node is its chip (PillWidget): a click on it toggles
  // the image's figure under the row, or opens any other file, as the
  // chip's click does in a row's text (docs/plans/clones-pills-links.md).
  const cloneChipOpen = soleImage !== null && figureOpen(soleImage.path)
  const clickCloneChip = useCallback(
    (path: string) => {
      if (hasFigure(path)) toggleChip(path)
      else void localDataService.openAsset(path)
    },
    [toggleChip],
  )

  // The row menu's "Attach file…" (`useAttachFiles`, shared with the title).
  const attachFiles = useAttachFiles(divRef, item.block.id, liveBlockContent)

  // The figure's Delete: the link goes from the text, the bytes stay. A
  // row that holds nothing else — the image its whole text, no children,
  // no note — goes with it, one undoable step; a row with children stays
  // as their parent, and a note keeps its row too.
  const removeLink = useCallback(
    (path: string) => {
      if (soleImage?.path === path && childCount === 0 && blockNote === '') {
        onDeleteRow()
        return
      }
      if (figureOpen(path)) toggleCollapsedKey(figureKey(path))
      const el = divRef.current
      if (el && removeFileChipFromEditor(el, path)) {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContent' }))
        return
      }
      void (async () => {
        await localDataService.updateBlock(item.block.id, removeAttachmentLink(editorLiveContent ?? liveBlockContent, path), null)
        bump()
      })()
    },
    [divRef, editorLiveContent, liveBlockContent, item.block.id, parentBlockId, bump, soleImage?.path, childCount, blockNote, onDeleteRow, figureOpen, figureKey, toggleCollapsedKey],
  )
  removeLinkRef.current = removeLink

  // A chip whose figure is open is tinted (design-system D40), every open
  // one at once, until the figure collapses. The chips live in the
  // editor's DOM, so the open set is mirrored onto them as `data-open`,
  // the way selection is; this pairs with AttachmentPreviews' own open
  // computation.
  // One string the effect can key on: the figures open now.
  const openFigures = fileLinksIn(attachmentsContent)
    .filter(f => hasFigure(f.path) && figureOpen(f.path))
    .map(f => f.path)
    .join('\n')
  useEffect(() => {
    const el = divRef.current
    if (!el) return
    const open = new Set(openFigures === '' ? [] : openFigures.split('\n'))
    for (const chip of el.querySelectorAll<HTMLElement>('.file-chip[data-file-path]')) {
      if (open.has(chip.dataset['filePath']!)) chip.dataset['open'] = 'true'
      else delete chip.dataset['open']
    }
  }, [divRef, openFigures, attachmentsContent])

  // The figures draw under the text, above the note, live off the editor
  // so a pasted image shows on the same tick its chip lands.
  // A row of the outline whose whole text is a bare address takes its page's
  // title as its label once its card has it; a field's value keeps its address.
  const bareSole = decoration.structural && !attachmentsContent.trim().startsWith('[[') ? soleWebLink(attachmentsContent) : null
  const attachmentSlot = decoration.contentCell === null && (hasLinks(attachmentsContent) || rowLinks.length > 0) ? (
    <AttachmentPreviews
      blockId={item.block.id}
      content={attachmentsContent}
      isOpen={figureOpen}
      onOpenFullScreen={(path, label) => setLightbox({ path, label, hostId: item.block.id })}
      onRemoveLink={removeLink}
      links={rowLinks.length > 0 ? { isOpen: linkCardOpen, onClose: toggleLinkCard, bare: bareSole } : undefined}
    />
  ) : undefined
  // The address whose Keep page panel shows under the row, asked by a link's
  // toolbar or the row's menu, and the editor Edit link opens (your Inbox
  // of 2026-11-17, docs/plans/web-link-pill.md).
  // Each ask opens the panel afresh, a second keep of the same address too.
  const [keeping, setKeeping] = useState<{ url: string; title: string; ask: number } | null>(null)
  const [webLabelAnchor, setWebLabelAnchor] = useState<HTMLElement | null>(null)
  // The row's text as of when it was last left: its one link, for the menu.
  const committedContent = editingFrom ?? liveBlockContent
  // Keep page's panel, under the row; the page it makes shows through its
  // link, in a portal under the row (docs/plans/keep-page.md).
  const webEmbedSlot =
    keeping === null ? undefined : (
      <div className="web-embed" contentEditable={false}>
        <KeepPage key={keeping.ask} url={keeping.url} title={keeping.title} onCancel={() => setKeeping(null)} onKept={(pageId) => openPortal(rowKey, pageId)} />
      </div>
    )
  // How its list shows (V1), on a line of its own right above the list, under
  // the row's Properties, while the list is open: on the row's line, at the
  // right, it read as the page's and pushed the row's tags down; above the
  // Properties, it read as theirs (2026-10-11).
  const viewSlot =
    item.block.view !== undefined && !isRestingView(item.block.id, item.block.view) && !collapsed && decoration.editors && decoration.belowSlots.includes('children') && decoration.header !== true ? (
      <div className="row-view">
        <ViewChip blockId={item.block.id} view={item.block.view} />
      </div>
    ) : undefined
  // The fields its list shows (`:SHOW:`), at the row's end: after its tags,
  // inside their group, so the two wrap together and stay pushed right.
  const detailsSlot = item.view?.details !== undefined ? <RowDetails details={item.view.details} /> : null
  // A clipping's mark (MD2b): after its passage, carried by the pill, so it
  // follows the passage's last word, as on the clipping's page (TASKS.md,
  // Outliner, 2026-10-18). A quote made by hand has no place to open.
  const quoteTools = isQuoteKind && decoration.editors && noterPage(codeSource.clipPlace) !== null ? (
    <QuoteBlockTools
      blockId={item.block.id}
      clipPlace={codeSource.clipPlace}
      clipDocument={codeSource.clipDocument}
      ancestorIds={ancestorIds}
      onOpen={(hostId, path, label) =>
        setLightbox({ path, label, hostId, place: noterPage(codeSource.clipPlace) ?? undefined, passage: liveBlockContent })
      }
    />
  ) : null
  // A search result's path, above it, when its search node shows paths
  // (docs/plans/views.md, `:SHOW:`): where the node lives, a crumb opening
  // that place, as a References entry's path does.
  const resultPath = item.view?.path
  const pathSlot =
    resultPath !== undefined && resultPath.length > 0 ? (
      <div className="row-path">
        <EntryPath
          ancestors={resultPath}
          onNavigate={(index) => {
            const target = resultPath[index]
            if (target === undefined) return
            const path = resultPath.slice(0, index).map((a) => a.blockId)
            navigateToBlock(target.blockId, path, seenPathFrom(path), 'reference')
          }}
        />
      </div>
    ) : undefined
  const underRowSlot =
    attachmentSlot !== undefined || noteSlot !== undefined || webEmbedSlot !== undefined ? (
      <>
        {attachmentSlot}
        {webEmbedSlot}
        {noteSlot}
      </>
    ) : undefined
  rowContextRef.current = {
    children,
    hasChildren,
    collapsed,
    tags,
    content: liveBlockContent,
    mentionActive: mentionQuery !== null,
    tagActive: tagQuery !== null,
  }

  // Virtual pill: the row's content is a sole link to ANOTHER block
  // (e.g. `[[id:X][label]]` only, nothing else) whose node shows whole
  // somewhere else too. Data-wise this row is a singleton wrapper
  // (placementCount=1, so `isPill` is false), but VISUALLY it represents the
  // link target — same shape as a clone pill — as the blur-time
  // `convert_to_clone` will make it. A link to a node in no other place is
  // no pill: the conversion leaves it a link, and the row draws and clicks
  // as one (docs/plans/exact-clones.md, decision 9). The `useState`
  // initializer captures the mount-time value from `item.block.content`;
  // later content changes flow through the effect below (external
  // updates) and `refreshVirtualPill` (live DOM updates during typing).
  //
  // A link to a calendar date is the exception. A date stays a link
  // (`convertToClone` refuses to clone it), so the row stays a plain link that
  // navigates on click. It dresses as a pill only once its target is known
  // NOT to be a date, which costs a regular sole link one round trip.
  const [soleLinkTarget, setSoleLinkTarget] = useState<string | null>(() => {
    if (!decoration.pillable) return null
    const link = parseSoleLink(item.block.content)
    return link != null && link.id !== item.block.id ? link.id : null
  })
  useEffect(() => {
    if (!decoration.pillable || hasChildren) {
      setSoleLinkTarget(null)
      return
    }
    const link = parseSoleLink(liveBlockContent)
    setSoleLinkTarget(link != null && link.id !== item.block.id ? link.id : null)
  }, [liveBlockContent, decoration.pillable, hasChildren, item.block.id])
  const refreshVirtualPill = useCallback(() => {
    if (!decoration.pillable || hasChildren) {
      setSoleLinkTarget(null)
      return
    }
    const el = divRef.current
    if (!el) return
    const live = serializeEditorDOM(el)
    const link = parseSoleLink(live)
    const sole = link != null && link.id !== item.block.id
    // A space typed or deleted beside the link takes no room (D133).
    measureSoleLinkRoom(el, sole ? el.querySelector('.inline-link') : null)
    setSoleLinkTarget(sole ? link.id : null)
  }, [decoration.pillable, hasChildren, item.block.id])
  const soleLinkIsDate = useIsCalendarBlock(soleLinkTarget)
  const soleNodeLink = soleLinkTarget !== null && soleLinkIsDate === false
  // A row typed as one link to a node that shows whole somewhere else too is
  // that node, as leaving it makes it a placement: a pill with the diamond.
  // A link to a node in no other place is a link, and stays one: a row of
  // its own holding it, drawn and clicked as a link (docs/plans/exact-clones.md,
  // decision 9, your words of 2026-11-19: "i want it to *be* a link!").
  const virtualCloneOf = useLinkRowCloneOf(item.block.id, soleNodeLink ? soleLinkTarget : null, soleNodeLink)
  const isVirtualPill = soleNodeLink && virtualCloneOf !== null
  // The node a link alone on a row stands for, typed or left so, a pill or a
  // link: `#` typed after it tags the node (`applyTagAndAdd`), so its chips
  // are the node's.
  const standsFor = soleNodeLink ? soleLinkTarget : null
  useLayoutEffect(() => {
    const el = divRef.current
    if (el) measureSoleLinkRoom(el, isVirtualPill ? el.querySelector('.inline-link') : null)
  }, [isVirtualPill, divRef])
  // A row whose text is one link, still being typed in, takes the colour the
  // pill row it becomes will take: its node's tag's, the blend for several
  // (D133), from the tags its links bring (`lib/link-tags.ts`).
  const soleLinkTags = useSyncExternalStore(subscribeLinkTags, () =>
    standsFor === null ? null : (linkTagsSnapshot().get(standsFor) ?? null),
  )
  const soleLinkTint = useMemo((): string | undefined => {
    if (standsFor === null) return undefined
    const ownName = tagColors.byId.get(standsFor)
    const ownColor = ownName === undefined ? undefined : tagColors.byName.get(ownName)
    if (ownColor !== undefined) return tagTintVar(ownColor)
    const tints: string[] = []
    for (const tag of soleLinkTags ?? []) {
      const color = tagColors.byName.get(tag)
      if (color !== undefined) tints.push(tagTintVar(color))
    }
    return blendTagTints(tints) ?? undefined
  }, [tagColors, standsFor, soleLinkTags])
  // The bullet's shape says what the block is (lib/bullet-glyph.ts); a
  // field's comes from its definition's type.
  const definitionTypes = usePropertyDefinitionTypes()
  const bulletGlyph = bulletGlyphFor({
    isSearch: isSearchKind,
    // The fact wins over the placement: a tag block drawn anywhere takes
    // the tag glyph.
    isTag: isTagBlock || isLiveTag,
    fieldType: isPropertyDefinition ? (definitionTypes?.get(item.block.id) ?? null) : null,
    isClone: isCloneRendering || isVirtualPill || !!asClonePill || decoration.cloneGlyph === true,
  })
  // A row that is only a link stands for its target (a mention just made,
  // before leaving the row makes it a clone): it shows the target's tags,
  // the ones `#` puts there, and a chip's × takes one off the target.
  const linkTargetTags = useTags(standsFor)
  const shownTags = standsFor !== null ? linkTargetTags.tags : tags
  // The bullet's tooltip: its times, under them where it was made, and
  // where it came from when it wasn't typed here, or the app that changed
  // it since your last edit (F6). No mark on the row says so (your answer,
  // 2026-11-18): the Origin criterion finds such rows.
  const madeAtLine = usePlaceLine(item.facts?.madeAt)
  const originSaid = originWords(item.facts?.origin, item.facts?.changedBy) ?? undefined
  const bulletTimesTitle = bulletTitle(blockTimesTitle(item.block.createdAt, item.block.updatedAt), madeAtLine, originSaid)
  const removeShownTag = standsFor !== null ? linkTargetTags.removeTag : removeTag

  // The pill hook owns the editor's pill-mode state and all the keyboard
  // gestures that flow through it. We give it the data-derived `isPill`,
  // the live-driven `isVirtualPill`, the canonical content (for seed +
  // sync), and the per-surface implementations of detach / reify /
  // Enter / non-pill key delegation.
  const {
    pillModeActive,
    isEditingPill,
    initialEditorHtml,
    handlePillKeyDown,
    handlePillDoubleClick,
    armCloneWarning,
    tickCloneWarning,
    showCloneEditWarning,
    resetOnBlur: resetPillOnBlur,
  } = usePillModeEditor({
    divRef,
    isPill,
    isVirtualPill,
    // A tag row shows its name with spaces (`displayTagName`); the block
    // keeps the Org form, and leaving the row stores it (`commitTagName`).
    blockContent: isTagBlock ? displayTagName(liveBlockContent) : liveBlockContent,
    code: isCodeKind,
    warningCount: livePlaceCount,
    onDetach: onDeleteRow,
    onReifyOnType: onReifyOnTypeRow,
    onTagKey: openTagInputOnPillTarget,
    onEnter: onEnterRow,
    delegateKeyDown: handleKeyDownWithMention,
  })

  // The tags follow the text's last word and wrap with it, each on its own
  // (your answers of 2026-10-29 and 2026-11-13): the text cell lays out its
  // text and the chips in one run of lines, so the browser places them, at
  // every key, in the frame the text changes. A typed cell and a code block
  // keep theirs at the row's right edge, as a code block's text isn't a
  // line of words.
  const inlineTags = shownTags.length > 0 && decoration.contentCell === null && !isCodeKind
  // A pill row's widget stands in the text cell where the editor would, its
  // tags after it.
  const pillInCell = isPill && !isEditingPill
  // A space before each chip: where a line may break, and gone at a line's
  // start, so a tag that wraps starts at the text's edge.
  const inlineTagChips = inlineTags ? (
    <span className="block-tags-inline">
      {shownTags.map((tag) => (
        <Fragment key={tag}>
          {' '}
          <TagChip tag={tag} onOpen={() => navigateToTag(tag)} onRemove={() => { void removeShownTag(tag) }} />
        </Fragment>
      ))}
      {/* A pill row's caret right of its pill stands after its tags (D133):
          the drawn caret reads this marker then (`pillCaretSlot`). */}
      {(pillInCell || isVirtualPill) && <span className="caret-slot caret-after-tags" data-caret-after-tags="" aria-hidden />}
    </span>
  ) : null
  // A press on the cell outside the text and its chips (the blank after the
  // tags, or beside a line the tags pushed down) puts the caret in the text,
  // at the nearest place on that line, else at its end, or a pill row's
  // right of its pill; the caret never stands after a tag. The marquee takes
  // a press there as one on the text (`canvasHooks.ts`).
  const onTextCellMouseDown = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    if (!inlineTags || readOnly || e.button !== 0 || !(e.target instanceof Element)) return
    if (e.target.closest('.block-tag') !== null) return
    if (pillInCell) {
      const widget = e.currentTarget.querySelector<HTMLElement>('[data-pill-widget]')
      if (widget === null || widget.contains(e.target)) return
      e.preventDefault()
      widget.dataset['enterSlot'] = 'right'
      // Focused already (the pill selected), it gets no focus event: told.
      if (document.activeElement === widget) widget.dispatchEvent(new Event(PILL_ENTER))
      else widget.focus({ preventScroll: true })
      return
    }
    const editor = divRef.current
    if (editor === null || !editor.isContentEditable || editor.contains(e.target)) return
    e.preventDefault()
    const at = document.caretRangeFromPoint(e.clientX, e.clientY)
    editor.focus({ preventScroll: true })
    const sel = window.getSelection()
    if (sel === null) return
    if (at !== null && editor.contains(at.startContainer)) sel.collapse(at.startContainer, at.startOffset)
    else {
      const end = document.createRange()
      end.selectNodeContents(editor)
      end.collapse(false)
      sel.removeAllRanges()
      sel.addRange(end)
    }
  }, [inlineTags, pillInCell, readOnly, divRef])

  // A tag row's name when the user started editing it. On blur, a change is
  // a rename of the tag everywhere it is used, not just of this row.
  const nameAtFocusRef = useRef('')
  // Typed into since it took focus. An empty row is trashed on blur only when
  // the user emptied it, or it had no text to begin with.
  const editedSinceFocusRef = useRef(false)
  // A row typed in under a filtered list stays shown until it's left, though
  // the filter stops matching it (docs/plans/view-filter.md).
  const filterHoldRow = filterAbove !== null ? (item.placement?.id ?? null) : null
  useEffect(() => {
    if (filterAbove === null || filterHoldRow === null) return
    const editor = divRef.current
    if (editor === null) return
    const hold = () => void localDataService.holdFilterRow(filterAbove, filterHoldRow)
    const release = () => void localDataService.holdFilterRow(filterAbove, null)
    editor.addEventListener('focus', hold)
    editor.addEventListener('blur', release)
    return () => {
      editor.removeEventListener('focus', hold)
      editor.removeEventListener('blur', release)
    }
  }, [filterAbove, filterHoldRow])
  const handleFocusWithCloneWarning = useCallback(() => {
    ctx.settleMove(item.block.id)
    editedSinceFocusRef.current = false
    nameAtFocusRef.current = divRef.current ? serializeEditorDOM(divRef.current) : item.block.content
    armCloneWarning()
    handleFocus()
    rowGestures?.onEditorFocus?.(nameAtFocusRef.current)
    if (fieldPickerEnabled) fieldPicker.onFocus()
  }, [ctx, item.block.id, armCloneWarning, handleFocus, rowGestures, divRef, item.block.content, fieldPickerEnabled, fieldPicker])

  // A row moved within its parent keeps its DOM, and may keep focus through
  // the reorder, so no focus event settles the move: its new position does.
  const placementPosition = item.placement?.position
  useEffect(() => {
    if (placementId === null || !ctx.isBlockMoving(item.block.id)) return
    const active = document.activeElement
    const row = active instanceof HTMLElement ? active.closest('[data-placement-id]') : null
    if (row?.getAttribute('data-placement-id') === placementId) ctx.settleMove(item.block.id)
  }, [ctx, item.block.id, placementId, placementPosition])

  // What the row does with the editor's text once it changes: typed, or put
  // there with no input event (a mention, a tag query taken out).
  const rereadRow = useCallback(() => {
    // Re-evaluate the sole-link state from live DOM so the row flips
    // into / out of the virtual-pill visual on the same input tick
    // — no waiting for the 300ms autosave roundtrip.
    refreshVirtualPill()
    const live = divRef.current ? serializeEditorDOM(divRef.current) : ''
    setEditorLiveContent(prev => (prev !== null || hasLinks(live) ? live : prev))
    rowGestures?.onEditorInput?.(live)
    if (fieldPickerEnabled) fieldPicker.onInput(live)
  }, [refreshVirtualPill, rowGestures, fieldPickerEnabled, fieldPicker, divRef])
  rereadRowRef.current = rereadRow

  const handleInputWithCloneWarning = useCallback((e: React.FormEvent<HTMLDivElement>) => {
    editedSinceFocusRef.current = true
    tickCloneWarning()
    handleInput(e)
    rereadRow()
  }, [tickCloneWarning, handleInput, rereadRow])

  // A click on a pill row's empty room outside its cell (the gap after the
  // bullet, the margin on its right) places the caret at the nearer side of
  // the pill: left of its text, before it; anywhere else, after it and its
  // tags. Its box fills the row's width, so there's little room beside it to
  // aim for (your note, 2026-11-18). The cell's own blank is the cell's
  // (`onTextCellMouseDown`).
  const handleRowClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isPill || isEditingPill) return
      if (!decoration.draggable || e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest('.block-title-cell')) return
      if (target.closest('.outline-item-bullet')) return
      if (target.closest('.outline-item-actions')) return
      if (target.closest('.block-decoration-chips')) return
      if (target.closest('.block-tag')) return
      if (target.closest('button, a, input, textarea, select, label')) return
      const cell = e.currentTarget.querySelector<HTMLElement>('.block-title-cell')
      const widget = cell?.querySelector<HTMLElement>('[data-row-pill]')
      if (!cell || !widget) return
      widget.dataset['enterSlot'] = e.clientX < cell.getBoundingClientRect().left ? 'left' : 'right'
      if (document.activeElement === widget) widget.dispatchEvent(new Event(PILL_ENTER))
      else widget.focus({ preventScroll: true })
    },
    [isPill, isEditingPill, decoration.draggable],
  )

  const handleBlur = useCallback(async () => {
    // Exit pill edit-mode and any pill-selected state, and flush the
    // debounced save. Unconditional: this is cleanup, not policy, and it has
    // to run before any early return below — otherwise a row that declines
    // the tree's blur behaviour would also silently drop the edit the user
    // just typed.
    // A split's cut still held when the row loses the caret lands first, so
    // the save below never keeps the tail here as well as in the new row.
    applyPendingCut()
    resetPillOnBlur()
    handleEditorBlur()
    fieldPicker.onBlur()
    // Cmd+F's box or the file picker, opened over this row, holds it: the
    // box may link into it, the picker's files land in it, and the policy
    // below runs when they let it go (lib/row-hold.ts).
    if (isRowHeld(divRef.current)) return
    // Another app took the window's focus (an app switch, a panel of the
    // OS's): the editor keeps the caret, and what leaving the row does waits
    // until the caret leaves it here.
    if (divRef.current !== null && (document.activeElement === divRef.current || !document.hasFocus())) return
    // A past version in view (H2), or a read-only outline (the Trash):
    // nothing to settle.
    if (historyInView() || readOnly) return
    // What happens NEXT is policy, and a surface can own it. The tree's is
    // auto-trash an empty block, collapse a spent wrapper, convert a sole
    // link into a clone. A value cell removes the empty value and rebinds a
    // sole link to the block it names — the same two intentions, against a
    // field instead of a placement.
    if (rowGestures?.onBlur) {
      const liveEl = divRef.current
      await rowGestures.onBlur(liveEl ? serializeEditorDOM(liveEl) : '', rowContextRef.current)
      return
    }
    // Everything past here is expressed in placement terms.
    const placement = item.placement
    if (placement === null) return
    if (isProcessing.current) return  // guard: don't auto-trash during structural ops
    if (ctx.isBlockMoving(item.block.id)) return  // guard: block is mid-move (context-level, survives remount)
    if (ctx.isBlurSuppressed()) return  // guard: marquee multi-action in flight
    if (PROTECTED_IDS.has(item.block.id)) return
    if (isSearchKind) return  // search nodes don't auto-trash on empty title — backspace-empty reverts to plain instead
    if (!tagsLoaded) return  // guard: tags still loading after remount — don't auto-trash
    // A row an undo just took away can blur on its way out. Its block is in
    // the trash already, or gone for good, and cleaning it up again would be
    // a new step, which empties the redo stack.
    if (await localDataService.isBlockTrashed(item.block.id)) return
    const el = divRef.current
    const content = el ? serializeEditorDOM(el) : ''
    // A row typed inside a tag's `Fields` container resolves to a property
    // definition bound to that tag. Blur is the commit point the codebase
    // already uses for this shape of conversion (sole-link → clone, just
    // below), and it keeps a half-typed name from minting a property.
    if (parentKind === FIELDS_KIND && content.length > 0) {
      const bound = await localDataService.bindTypedFieldRow(item.block.id)
      if (bound !== null && bound.defId !== item.block.id) {
        // Undoable as one step: the receipt names the definition it may have
        // minted, the placement it replaced in each container, and whether
        // the typed row was trashed. `unbindTypedFieldRow` reverses exactly
        // those, by their original ids.
        historyStore.run({ kind: 'bindTypedFieldRow', bound }, bound.placeholderId)
        // One undo takes the row, its name and the bind, as for a pick.
        historyStore.absorbRow(item.block.id, placement.id)
        // Global: this created a definition, bound it to a tag and replaced
        // a row — the Properties anchor, the tag's fields and this outline
        // all moved.
        bump()
        return
      }
    }
    // A tag row in the Tags outline (C4). Its name is canonicalised the way
    // the # menu does, and a changed name renames the tag on every block
    // carrying it — renaming the row alone left them all on the old name.
    // A rename the main process refuses (the name is another tag's) puts the
    // old name back, since a half-renamed tag is two tags.
    if (isTagBlock && content.trim().length > 0) {
      const shown = await commitTagName(item.block.id, content, nameAtFocusRef.current)
      if (shown !== null && divRef.current && serializeEditorDOM(divRef.current) !== shown) {
        setEditorContent(divRef.current, shown)
      }
      // A name left as it was changes nothing, and refreshes nothing: the
      // whole page's refresh at every tag the arrows passed stalled them
      // (your report, 2026-10-21).
      if (shown !== null) bump()
      return
    }
    if (content.length === 0 && tags.length === 0) {
      // Clones and blocks with children are preserved when blank — auto-trash
      // would silently destroy meaningful structure. The empty row stays put
      // and the user can remove it explicitly via the contextual menu.
      // "Clone" here means any block with multiple renderings: another
      // outline placement OR a property-value field referencing it.
      // Uses the live rendering count so a clone whose other instances
      // were just deleted (in the references panel, marquee, …) is
      // correctly recognized as a singleton on the very next blur.
      if (liveRenderingCount > 1 || hasChildren || noteRef.current !== '') return
      // A done task its view hides is a row too, which its count leaves out.
      if (item.block.view?.hideDone === true && (await localDataService.childPlaces(item.block.id)).length > 0) return
      // An editor that came up blank by itself, over a block that still has
      // text, is not the user emptying it. Trashing it lost a node's text for
      // good (the pill seed, 2026-09-26).
      if (!editedSinceFocusRef.current && liveBlockContent !== '') return
      // A blank a step made (Enter, a field picked) and nobody used goes
      // with that step, so undo doesn't bring back an empty row.
      if (await historyStore.cleanUpCreation(item.block.id, rowKey, () => deleteEmptyRow(placement.position, true))) {
        bump()
        return
      }
      // Batch the auto-trash with the wrapper-collapse check so single Cmd+Z
      // reverses both, and so the collapse fires immediately when this child
      // was the last one inside a sole-link wrapper. Without the collapse
      // here, the wrapper sits as a stale wrapper-with-no-children until the
      // next blur on the wrapper itself happens to re-fire convert_to_clone.
      await historyStore.batch('blur-auto-trash', () => deleteEmptyRow(placement.position, true), item.block.id)
      bump()
      return
    }
    // Clone detection: if sole content is a block reference and no children, convert to clone.
    // A code block's code is never a link (C3).
    if (!hasChildren && !isCodeKind) {
      const soleLink = parseSoleLink(content)
      if (soleLink && soleLink.id !== item.block.id) {
        try {
          // The swap is one row to the user (`lib/row-presence.ts`): the
          // old placement's row neither leaves nor the new one's arrives.
          const newPlacementId = await recordConvertToClone(rowKey, item.block.id, soleLink.id)
          bump(undefined, undefined, { swapped: [[rowKey, newPlacementId]] })
          return
        } catch {
          // Referenced block may not exist or is trashed — skip conversion silently.
        }
      }
      // A file a node already holds, alone on the row (a copied chip pasted
      // into it): the row joins that node, as a mention does, through the
      // same guards (docs/plans/clones-pills-links.md, "do what I mean").
      const soleFile = parseSoleFileLink(content)
      if (soleFile !== null) {
        const node = await localDataService.fileNodeFor(soleFile.path, item.block.id)
        if (node !== null) {
          try {
            const newPlacementId = await recordConvertToClone(rowKey, item.block.id, node)
            bump(undefined, undefined, { swapped: [[rowKey, newPlacementId]] })
            return
          } catch {
            // Refused (the parent holds the node already…): the row keeps the file.
          }
        }
      }
    }
  }, [applyPendingCut, handleEditorBlur, resetPillOnBlur, item.block.id, item.block.kind, rowKey, item.placement?.position, liveRenderingCount, divRef, bump, tags, tagsLoaded, ctx, hasChildren, parentBlockId, parentPlacementId, grandparentBlockId, isSearchKind, parentKind, rowGestures, isTagBlock, tagContext, ensureExpanded, deleteEmptyRow, liveBlockContent, isCodeKind, readOnly])

  // The box or the picker let the row go with the caret elsewhere: the
  // blur it held runs now.
  useEffect(() => {
    const el = divRef.current
    if (!el) return
    const onSettle = () => { void handleBlur() }
    el.addEventListener(SETTLE_BLUR_EVENT, onSettle)
    return () => el.removeEventListener(SETTLE_BLUR_EVENT, onSettle)
  }, [divRef, handleBlur])

  // MouseDown on a rendered inline-link span → hoist to that block.
  // Alt+mouseDown toggles an in-place portal view under this row: a fresh
  // alt-click opens, a repeat alt-click on the same pill dismisses.
  const handleLinkHoist = useLinkClickHoist(
    useCallback((id: string) => onHoist(id, []), [onHoist]),
    useCallback(
      (linkBlockId: string) => togglePortal(rowKey, linkBlockId),
      [togglePortal, rowKey],
    ),
  )
  const handleAutoLinkClick = useAutoLinkClick()
  // Cmd or Shift on a pill, or on a bullet's double click, opens the node in
  // a new tab or the side pane, as on a link (W1, W3).
  const openElsewhere = useOpenElsewhere()
  const openPillElsewhere = useCallback(
    (e: ReactMouseEvent) => openElsewhere(item.block.id, e, ancestorIds),
    [openElsewhere, item.block.id, ancestorIds],
  )
  // Combined mouseDown: auto-link Cmd-click wins first (it only fires with
  // the modifier and won't be confused with inline-link hoist). Falls
  // through to the inline-link handler otherwise.
  const handleDivMouseDown = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      // A triple-click selects the whole row, pills included (your report,
      // 2026-10-10). Left to Chromium, the third press selects the
      // paragraph, which an atomic pill cuts short: before the pill it
      // collapsed to the row's start, after it it took the tail alone.
      if (e.detail >= 3 && e.button === 0) {
        e.preventDefault()
        selectAllContents(e.currentTarget)
        return
      }
      // An attachment chip (A2): an image toggles its preview below, any
      // other file opens in its OS default app. Atomic like a pill, so the
      // press never moves the caret into it.
      const chip = e.target instanceof Element ? e.target.closest<HTMLElement>('.file-chip[data-file-path]') : null
      // A press on the text leaves a selected chip: the click that opened a
      // figure selected it, and while selected it hides the caret, so the
      // press seemed to do nothing until the row was left (your Inbox,
      // 2026-10-17).
      if (chip === null && e.button === 0) clearChipSelection()
      if (chip?.dataset['filePath']) {
        if (chip.dataset['renaming'] === 'true') return
        // Primary button only: a right-click is the row's context menu,
        // never a toggle.
        if (e.button !== 0) return
        e.preventDefault()
        const path = chip.dataset['filePath']
        // Another chip's wait flushes now; this chip's own is the
        // double-click grace, so it clears.
        settleChipClick(path)
        // The second press of a double-click: the rename takes it.
        if (e.detail > 1) return
        // The click selects the chip, as clicking a pill does: the editor
        // takes focus, the caret parks after the chip (hidden while the
        // filled chip IS the selection), and the figure toggle follows.
        const editor = e.currentTarget as HTMLElement
        editor.focus()
        setCursorBesideChip(chip, 'right')
        selectChip(chip)
        const wasOpen = figureOpen(path)
        const fire = () => {
          if (hasFigure(path)) {
            toggleChip(path)
            // Collapsed means deselected (the user's clarification): the
            // click that folds the figure takes the keyboard selection too.
            if (wasOpen) clearChipSelection()
          } else {
            void localDataService.openAsset(path)
          }
        }
        chipClickPending.current = {
          path,
          fire,
          timer: setTimeout(() => {
            chipClickPending.current = null
            fire()
          }, 250),
        }
        return
      }
      handleAutoLinkClick(e)
      if (e.defaultPrevented) return
      // A web link's pill (docs/plans/web-link-pill.md): a press selects it
      // and shows its toolbar, the caret parked after it, as a chip's press
      // does; a double press opens Edit link. Cmd+click opened it above.
      const webPill = e.target instanceof Element ? e.target.closest<HTMLElement>('.web-link[data-href], .auto-link[data-href]') : null
      if (webPill !== null && e.button === 0 && !readOnly && e.currentTarget.contains(webPill)) {
        e.preventDefault()
        // Alt: its kept page in place under the row, as a link to a node's
        // Alt+click shows its node; the bell where its address has none
        // (docs/plans/keep-page.md, The kept page is its link's).
        if (e.altKey) {
          const editor = e.currentTarget as HTMLElement
          void keptPagesOf(webPill.dataset['href'] ?? '').then(
            (pages) => (pages[0] !== undefined ? togglePortal(rowKey, pages[0].id) : ringRowBell(editor)),
            () => undefined,
          )
          return
        }
        ;(e.currentTarget as HTMLElement).focus()
        setCursorBesideChip(webPill, 'right')
        if (e.detail > 1) {
          clearChipSelection()
          setWebLabelAnchor(webPill)
          return
        }
        selectChip(webPill)
        setLinkPill(webPill)
        return
      }
      // Virtual pills are dressed-up inline-links representing the row
      // itself (the row's content is a sole link to the link's target).
      // Clicks should position the caret around the atomic pill — same as
      // a real clone-pill — NOT navigate to the link's target. Without
      // this guard the row looks like a styled pill but clicking its text
      // silently hoists, which surprises users who don't realize the row
      // is a sole-link wrapper.
      // The modified press is the one way a pill row opens from its pill,
      // as a link in text does: Cmd a new tab, Shift the side pane.
      if (isVirtualPill) {
        if (
          e.button === 0 &&
          soleLinkTarget !== null &&
          e.target instanceof Element &&
          e.target.closest('.inline-link') !== null &&
          openElsewhere(soleLinkTarget, e)
        ) {
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }
      void handleLinkHoist(e)
    },
    [handleAutoLinkClick, handleLinkHoist, isVirtualPill, soleLinkTarget, openElsewhere, toggleChip, selectChip, clearChipSelection, figureOpen, settleChipClick, readOnly, togglePortal, rowKey],
  )

  // If this row unmounts while a portal is open under it (host scrolled
  // out, hoist changed, etc.), drop the entry so stale state doesn't
  // resurface when an unrelated row later gets the same placement id.
  //
  // The close is deferred via a microtask so React StrictMode's dev-only
  // mount → unmount → mount double-invoke doesn't tear down a real,
  // user-opened portal: the row re-adds itself to `mountedHosts` before
  // the microtask fires, and we bail. Same defer also covers any other
  // transient unmount-then-remount React reconciliation may do.
  useEffect(() => {
    const placementId = rowKey
    portalHostMountCount.set(placementId, (portalHostMountCount.get(placementId) ?? 0) + 1)
    return () => {
      const next = (portalHostMountCount.get(placementId) ?? 1) - 1
      if (next <= 0) {
        portalHostMountCount.delete(placementId)
      } else {
        portalHostMountCount.set(placementId, next)
      }
      // Defer the close so a remount in the same tick (StrictMode
      // double-invoke, or React reconciliation remount with the same
      // key) cancels it. Refcount handles the case where the same
      // placement is rendered in multiple places (e.g. an outliner
      // row + a reference-entry copy inside that block's references
      // popover) — the close only fires when the LAST copy unmounts.
      queueMicrotask(() => {
        if ((portalHostMountCount.get(placementId) ?? 0) > 0) return
        closePortal(placementId)
      })
    }
  }, [rowKey, closePortal])

  // Snapshot of block IDs to tag at menu-open time: includes every
  // placement-row in the active marquee selection, but only when the
  // right-clicked row is itself part of that selection. Property-value
  // rows are skipped (they're not taggable as blocks). Null means single
  // mode — tag only this row's block.
  const [menuMultiTagIds, setMenuMultiTagIds] = useState<string[] | null>(null)
  // The blocks a batch from this menu acts on, when it was opened on a row
  // of a multi-selection (O3): the top-most selected rows.
  const [menuBatch, setMenuBatch] = useState<string[] | null>(null)
  // A bullet hoist records where this row's text sits, so the title flies
  // in from this rendering and no other (`lib/hoist-morph.ts`): its editor,
  // or the pill a clone row rests as, which has none (your Inbox of
  // 2026-11-19: a clone's page opened with no flight).
  const hoistFromBullet = useCallback((id: string, ancestors: string[]) => {
    // The sidebar's rows open their node as a jump, with no flight (R4).
    if (decoration.sidebar !== true) recordMorphOrigin(`title:${id}`, (divRef.current ?? pillSlotRef.current)?.closest('.block-title-cell'))
    ;(rowGestures?.onBulletHoist ?? onHoist)(id, ancestors)
  }, [rowGestures, onHoist, decoration.sidebar])

  const menuChipRef = useRef<HTMLElement | null>(null)
  // The web link the menu acts on: its address, the pill pressed (null for
  // the row's one link), and its kept pages, the newest first.
  const [menuWeb, setMenuWeb] = useState<{ url: string; pill: HTMLElement | null; kept: KeptPageRef[] } | null>(null)
  // The page the menu's chip opens, when a file node holds its file.
  const [menuChipPage, setMenuChipPage] = useState<string | null>(null)
  const handleRowContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    // A read-only row has no menu, unless its surface gives it one (a
    // trashed entry's Restore and Delete for good).
    if (readOnly && menuExtras === undefined) return
    menuRowRef.current = e.currentTarget
    // A pill inside the row's own text, not the pill a clone row is drawn
    // as: that one is the block itself, and its name is the block's content.
    const pill = e.target instanceof Element ? e.target.closest<HTMLElement>('.inline-link[data-link-id]') : null
    setMenuPill(pill && !isVirtualPill && divRef.current?.contains(pill) ? pill : null)
    const chip = e.target instanceof Element ? e.target.closest<HTMLElement>('.file-chip[data-file-path]') : null
    menuChipRef.current = chip && divRef.current?.contains(chip) ? chip : null
    setMenuChipPage(menuChipRef.current ? chipPageId(menuChipRef.current, item.block.id) : null)
    // A web link's pill under the press, or the row's one link: the menu's
    // link group acts on it, read first for a kept page (docs/plans/web-link-pill.md).
    const webPill = e.target instanceof Element ? e.target.closest<HTMLElement>('.web-link[data-href], .auto-link[data-href]') : null
    const pressed = webPill !== null && divRef.current?.contains(webPill) ? webPill : null
    const link = pressed?.dataset['href'] ?? (decoration.contentCell === null ? soleWebLink(committedContent) : null)
    const at = { x: e.clientX, y: e.clientY }
    const open = (kept: KeptPageRef[]) => {
      setMenuWeb(link === null ? null : { url: link, pill: pressed, kept })
      setMenuPos(at)
    }
    if (link === null) open([])
    else void keptPagesOf(link).then(open, () => open([]))
    setMenuMultiTagIds(selectedTagTargets(ctx.rows, rowKey, selectedIds))
    const batch =
      selectedIds.size > 1 && selectedIds.has(rowKey) ? selectionActionsRef.current?.selectedBlockIds() ?? [] : []
    setMenuBatch(batch.length > 1 ? batch : null)
  }, [rowKey, selectedIds, isVirtualPill, divRef, item.block.id, readOnly, menuExtras, decoration.contentCell, committedContent])
  const closeMenu = useCallback(() => setMenuPos(null), [])
  // `move to…` needs a placement to move: a property value has none, and
  // protected blocks stay where they are.
  const movablePlacement =
    decoration.structural && item.placement && !PROTECTED_IDS.has(item.block.id) ? item.placement : null
  const canDelete = !PROTECTED_IDS.has(item.block.id) && rowGestures?.canDelete !== false
  // A pin in the sidebar is the node's place under Pinned: Unpin takes it
  // away, and Delete, which would remove that same place, is left out
  // (your answer, 2026-11-16). Its rows and Recent's keep it.
  const isPinRow = decoration.sidebar === true && item.placement?.parentId === FAVORITES_BLOCK_ID
  // A web link's own group in the menu (your Inbox of 2026-11-17), for the
  // pill pressed or the row whose whole text is one link
  // (docs/plans/web-link-pill.md): Open link, in the browser; Keep page…,
  // or once the address has a kept page, Open page and Keep today's
  // version…, which adds a dated one beside it (your answer, 2026-11-17);
  // Show preview, which opens its card, the page read afresh, or Remove
  // preview, which closes it, whatever Settings › Previews says; Show page,
  // once kept, which opens the kept page in place; Edit link…, its label and
  // address in one panel, an empty label going back to the address. Its
  // toolbar holds the same.
  const rowLink = decoration.contentCell === null ? soleWebLink(committedContent) : null
  // A link's card switch, for any web link the row holds.
  const previewSwitchOf = (href: string): 'show' | 'remove' | null => (rowLinks.includes(href) ? (linkCardOpen(href) ? 'remove' : 'show') : null)
  const switchPreviewOf = (href: string) => {
    if (linkCardOpen(href)) toggleLinkCard(href)
    else void forgetLinkPreview(href).then(() => ensureExpanded(linkCardKey(href)))
  }
  const keepLink = (url: string, pill: HTMLElement | null) => setKeeping((was) => ({ url, title: (pill?.textContent ?? '').trim() || url, ask: (was?.ask ?? 0) + 1 }))
  const rowPill = () => divRef.current?.querySelector<HTMLElement>('.web-link[data-href], .auto-link[data-href]') ?? null
  const menuLink = menuWeb !== null && (menuWeb.pill !== null || menuWeb.url === rowLink) ? menuWeb : null
  const previewExtras: MenuExtra[] =
    menuLink === null
      ? []
      : [
          // The page itself, in the browser: a kept page's Archived at too (your Inbox of 2026-11-17).
          { label: 'Open link', onSelect: () => void openUrl(menuLink.url) },
          // The address itself; Copy link, further down, is the node's own aleph:// link.
          { label: 'Copy address', onSelect: () => void navigator.clipboard.writeText(menuLink.url).then(() => showToast('Address copied')) },
          ...(menuLink.kept[0] === undefined
            ? [{ label: 'Keep page…', onSelect: () => keepLink(menuLink.url, menuLink.pill ?? rowPill()) }]
            : [
                // The kept page, in place under the row, as a link to a node's Alt+click shows it.
                { label: portalLinkId === menuLink.kept[0]!.id ? 'Hide page' : 'Show page', onSelect: () => togglePortal(rowKey, menuLink.kept[0]!.id) },
                { label: 'Open page', onSelect: () => void jumpToBlock(menuLink.kept[0]!.id, 'link') },
                { label: 'Keep today’s version…', onSelect: () => keepLink(menuLink.url, menuLink.pill ?? rowPill()) },
              ]),
          ...(previewSwitchOf(menuLink.url) === 'show'
            ? [{ label: 'Show preview', onSelect: () => switchPreviewOf(menuLink.url) }]
            : previewSwitchOf(menuLink.url) === 'remove'
              ? [{ label: 'Remove preview', onSelect: () => switchPreviewOf(menuLink.url) }]
              : []),
          {
            label: 'Edit link…',
            onSelect: () => {
              const link = menuLink.pill ?? rowPill()
              if (link !== null) setWebLabelAnchor(link)
            },
          },
        ]
  // The same edit a link pill's Edit label makes (`useEditLinkLabel`), on the row's web link.
  const editLinkLabel = useEditLinkLabel(divRef, item.block.id)
  // What every menu this row opens shares, whichever branch renders it.
  const menuBase = {
    at: menuPos,
    onClose: closeMenu,
    anchorRef: menuRowRef,
    blockId: item.block.id,
    ancestorIds,
    blockKind: isCodeKind ? CODE_KIND : (item.block.kind ?? null),
    protectedBlock: PROTECTED_IDS.has(item.block.id),
    // Where the row shows its list, "View…" sets how (V1).
    // A tag, a field's definition and their containers list in the schema's
    // order: no view (2026-10-11).
    listView:
      decoration.belowSlots.includes('children') &&
      decoration.header !== true &&
      !isTagBlock &&
      !isPropertyDefinition &&
      !isSchemaContainerKind(item.block.kind),
    onKindChanged: () => {
      ensureExpanded(rowKey)
      // The row reads its kind from the parent's list, which its change set lands.
      bump()
    },
    canDelete,
    onDelete: onDeleteRow,
    deleteLabel: rowGestures?.deleteLabel,
    offers: isPinRow ? offersOnAPin : rowGestures?.menuOffers,
    editorRef: divRef,
    extraItems: menuChipRef.current
      ? [
          ...(menuExtras ?? []),
          // The file's page, when a node holds it (docs/plans/clones-pills-links.md).
          ...(menuChipPage !== null
            ? [{
                label: isImageFileName(menuChipRef.current.dataset['filePath'] ?? '') ? 'Open image page' : 'Open file page',
                onSelect: () => onHoist(menuChipPage, []),
              }]
            : []),
          {
            label: 'Rename file…',
            onSelect: () => {
              const chip = menuChipRef.current
              if (chip) renameChip(chip)
            },
          },
        ]
      : menuExtras,
    linkItems: previewExtras,
    onEditNote: decoration.notes ? openNote : undefined,
    // A file has nowhere to go in code (C3).
    onAttachFile: decoration.editors && decoration.contentCell === null && !isCodeKind ? () => void attachFiles() : undefined,
    onPickLanguage: isCodeKind ? () => setLanguagePickerOpen(true) : undefined,
    hasNote: blockNote !== '',
    onToggleCheckbox: taskable ? taskActions.toggleCheckbox : undefined,
    hasCheckbox: taskState !== null,
  }

  // How many of the tasks directly under this row are done (O8), on any row
  // that has some, open or collapsed: "2/5", right after the text.
  // A closed row its list brought counts its tasks from its facts.
  // A long list held in part counts from its facts too: its rows aren't all here.
  const taskCount = isSearchKind || (readsChildren && !childrenLoading && moreChildren === 0) ? countTasks(children) : (rowFacts?.tasks ?? countTasks(children))
  const taskCountLabel = taskCount.total > 0 ? `${taskCount.done}/${taskCount.total}` : undefined

  // The children as the view lays them out (V1), and their keys in that
  // order for the visible-rows model (`lib/visible-rows.ts`): registered
  // from inside the row's body by `<RowList>`, so they sit under this row.
  const listedChildren = ownRows.listed
  const entries = viewEntries(listedChildren)
  const moreKey = `stop:more:${item.block.id}`
  // A list held as its first rows and a run at its end (a Tab into it,
  // EA10, §4): the press for the rows between stands between them. Counted
  // among the rows drawn here, less a field's own drawn under its settings.
  const heldFirstRun = moreChildren > 0 && childrenHeld.runs.length > 1 && childrenHeld.runs[0]![0] === 0 ? childrenHeld.runs[0]![1] : null
  const firstRun = heldFirstRun === null || listedChildren === children
    ? heldFirstRun
    : children.slice(0, heldFirstRun).filter((c) => listedChildren.includes(c)).length
  const valuesKeys = !collapsed && hasSettingsRows ? ownRows.values.map((c) => c.placement.id) : NO_KEYS
  const valuesArrive = useOwnRowsArrive(valuesKeys.length > 0, !collapsed && hasDefinitionRows && definitionMode !== null && !childrenLoading)
  const rowKeys = entryRowKeys(entries, item.block.id)
  const childKeys =
    hasChildren && !collapsed
      ? firstRun === null
        ? [...rowKeys, ...(moreChildren > 0 ? [moreKey] : [])]
        : [...rowKeys.slice(0, firstRun), moreKey, ...rowKeys.slice(firstRun)]
      : []
  // Select All reads the rest first (EA10, §4): its rows all show then.
  const childrenLength = childrenHeld.length
  const fillChildren = useMemo(
    () => (moreChildren > 0 ? () => wantChildren(0, childrenLength - 1, [[0, Number.MAX_SAFE_INTEGER]]) : null),
    [moreChildren, childrenLength, wantChildren],
  )
  const showMore = moreChildren > 0 ? (
    <ShowMoreRows
      stopKey={moreKey}
      count={Math.min(moreChildren, LIST_FIRST_WINDOW)}
      onShow={() => {
        const from = firstRun ?? storedChildren.length
        void wantChildren(from, from + LIST_FIRST_WINDOW - 1, [[0, Number.MAX_SAFE_INTEGER]])
      }}
    />
  ) : null
  // A tag's Fields and Template each end in their + row, open, on its page
  // and on the Tags page alike (docs/plans/tag-page-config-only.md). A
  // drawn Template's reads read-only and keeps it; a read-only outline's
  // written lists take none.
  const tagSlotAddRow = slotKind !== null && !collapsed && (!readOnly || isDrawnTemplate(item.block.id)) ? (
    slotKind === FIELDS_KIND ? (
      // Fields' + takes typing, the caret sent here after a field's pick: a
      // letter starts the next field with it, Enter adds an empty one, ↑/↓
      // and Escape leave (your answer of 2026-11-13). No stop for the
      // arrows passing by: a tag keeps its two, its row and its Fields.
      <>
        <AddBlockRow
          label="Add field"
          onAdd={() => addTagSlotRow(parentBlockId, slotKind, effectiveCollapseKey)}
          onType={(char) => {
            void typeHeldKeysInto(
              (editor) => editor.dataset.blockId !== undefined && editor.dataset.titleRow === undefined,
              () => addTagSlotRow(parentBlockId, slotKind, effectiveCollapseKey),
              char,
            )
          }}
          focusKey={addFieldKey(item.block.id)}
        />
      </>
    ) : (
      <AddBlockRow
        label="Add template content"
        onAdd={() => addTagSlotRow(parentBlockId, slotKind, effectiveCollapseKey)}
      />
    )
  ) : null

  // Calendar blocks get a simplified, non-editable render. The display
  // label comes from the decoration's `contentLabel` field — for day
  // blocks this is the formatted "Friday, 8 May" form, for year/month
  // it's the raw content (year string or month name).
  if (isCalendarBlock) {
    const displayLabel = decoration.contentLabel ?? item.block.content
    return (
      <>
        <BlockRowShell
          blockId={item.block.id}
          placementId={item.placement?.id}
          collapseKey={effectiveCollapseKey}
          foldable={!openWhatever}
          foldShows={foldShows}
          holds={bulletHasHiddenContent}
          propertyValueId={propertyValueId}
          propertyId={propertyId}
          libraryEntry={isLibraryEntry}
          atKey={atKeyRow}
          parentBlockId={parentBlockId}
          dndDisabled={!decoration.draggable}
          notTreePosition={!decoration.structural}
          task={taskState}
          text={item.block.content}
          calendar
          onRowContextMenu={handleRowContextMenu}
          layoutId={decoration.motion ? `row:${rowKey}` : undefined}
          bullet={
            <BlockBulletSmart
              blockId={item.block.id}
              title={bulletTimesTitle}
              ancestorIds={ancestorIds}
              hasHiddenContent={bulletHasHiddenContent}
              hasContent={bulletHasHiddenContent && hasContent}
              glyph="dot"
              onHoist={onHoist}
              onOpenElsewhere={openElsewhere}
              tinted={tags.length > 0}
              templated={!!item.block.templateTag}
              tint={bulletTint}
              tints={bulletTints}
              collapseKey={effectiveCollapseKey}
              passive={isInNonCollapsibleHost}
            />
          }
          content={<div className="block-editor-input calendar-label" data-task-count={taskCountLabel}>{displayLabel}</div>}
          note={noteSlot}
          collapsed={collapsed}
          below={hasChildren ? (<>
            <RowList rank={[RANK.children]} keys={childKeys} fill={fillChildren} />
            {children.map((child, index) => (
            <OutlineItem
              key={child.block.id}
              item={child}
              parentBlockId={item.block.id}
              parentKind={item.block.kind}
              tagContext={childTagContext}
              parentPlacementId={item.placement?.id}
              grandparentBlockId={parentBlockId}
              siblings={children}
              selfIndex={index}
              ancestorIds={[...ancestorIds, item.block.id]}
              onHoist={onHoist}
              parentIsCalendarBlock
              disableMorph={!decoration.motion}
            />
            ))}
            {showMore}
          </>) : null}
        />
        <BlockMenu
          {...menuBase}
          movablePlacement={null}
          // A calendar day is generated from the calendar, so it is the one
          // row that cannot become a search node. Stated here, by name.
          kindFixed
        />
      </>
    )
  }

  // The tag input: boxed beside the tags when opened from the menu, inline
  // after the pill as `#query` when opened by typing `#` on a pill row.
  const tagInputField = (
    <BlockTagInput
      inline={tagInputInline}
      targetCount={tagInputTargetIds?.length}
      onApply={applyTagInputResult}
      onClose={(by) => {
        if (by === 'key') giveCaretBackFromTagInput()
        closeTagInput()
      }}
    />
  )

  // One child's row, under the children or under the setting it belongs
  // to: the same `OutlineItem` either way (rule §10). Its siblings are the
  // list as the file holds it, so what a gesture writes keeps its place
  // among them all; the row above it is the one drawn there.
  const drawChild = (
    child: BlockWithPlacement,
    index: number,
    prev: BlockWithPlacement | null | undefined,
    drawn?: BlockWithPlacement[],
  ): ReactNode => {
    // Cycle guard: a block already up the ancestor chain would
    // otherwise recurse forever. Render it with a per-occurrence
    // collapse key (cycle:…) that defaults to collapsed. The user
    // can click to drill in, one level at a time.
    const isCycle =
      child.block.id === item.block.id ||
      ancestorIds.includes(child.block.id)
    const childCollapseKey = isCycle ? `cycle:${child.placement.id}` : undefined
    // Children of a search node share placement.ids with the same
    // blocks rendered elsewhere in the tree. Disable the morph for
    // the result rows so motion doesn't bridge them with their
    // canonical-position renderings (which would visually teleport
    // those rows into the search node when it expands).
    //
    // The same holds under any row that is itself off motion: a
    // value cell or a listing entry is a copy, so its subtree is too.
    // A date value is the day, and expanding it rendered the day's
    // rows a second time inside the properties table. Those copies
    // mounted last, motion made them the lead of each `row:` id, and
    // the real rows flew into the value cell and faded out, leaving
    // their space empty on every visit to the day.
    const childDisableMorph = !decoration.motion || isSearchKind
    const childRow = (
      <OutlineItem
        key={child.block.id}
        item={child}
        // A result is the node, shown by the query: its place in the
        // tree is elsewhere, so it takes no tree gesture here.
        decorationOverrides={isSearchKind ? SEARCH_RESULT : undefined}
        parentBlockId={item.block.id}
        parentKind={item.block.kind}
        tagContext={childTagContext}
        parentPlacementId={item.placement?.id}
        grandparentBlockId={parentBlockId}
        siblings={children}
        selfIndex={index}
        viewPrev={prev}
        drawnSiblings={drawn}
        ancestorIds={[...ancestorIds, item.block.id]}
        onHoist={onHoist}
        // A day's rows in the continuous calendar (VZ2) stay the day's.
        parentIsCalendarBlock={role.role === 'calendar'}
        collapseKey={childCollapseKey}
        disableMorph={childDisableMorph}
      />
    )
    // A tag's Template drawn from no block reads read-only, and is
    // no row to select: only its + row acts.
    return isDrawnTemplate(child.block.id) ? (
      <ReadOnlyRows key={child.block.id}>
        <HiddenRows>{childRow}</HiddenRows>
      </ReadOnlyRows>
    ) : childRow
  }
  const valuesRows = valuesKeys.length === 0
    ? undefined
    : { keys: valuesKeys, rows: ownRows.values.map((child, at) => drawChild(child, children.indexOf(child), ownRows.values[at - 1] ?? null, ownRows.values)), arrives: valuesArrive }

  return (
    <ListFilterContext.Provider value={filterHere}>
    <BlockRowShell
      {...(isSearchKind ? { itemRef: searchRegionRef } : {})}
      blockId={item.block.id}
      placementId={item.placement?.id}
      collapseKey={effectiveCollapseKey}
      propertyValueId={propertyValueId}
      propertyId={propertyId}
      libraryEntry={isLibraryEntry}
      atKey={atKeyRow}
      parentBlockId={parentBlockId}
      dndDisabled={!decoration.draggable}
      notTreePosition={!decoration.structural}
      task={taskState}
      text={item.block.content}
      // A day heading (VZ2) is the day, in the main render for its slots.
      calendar={isCalendarBlock || decoration.dayHeading === true}
      stayOpen={decoration.dayHeading === true}
      foldable={!openWhatever}
      foldShows={foldShows}
      holds={bulletHasHiddenContent}
      pillMode={isPill || isVirtualPill}
      {...(decoration.dayHeading === true ? { itemClassName: 'is-day-heading' } : {})}
      {...((isPill && isEditingPill) || isVirtualPill || taskState !== null || isCodeKind || isQuoteKind || decoration.header === true || decoration.dayHeading === true
        ? {
            rowClassName: [
              decoration.header === true ? 'is-group-header' : null,
              decoration.dayHeading === true ? 'is-day-heading' : null,
              isPill && isEditingPill ? 'is-pill-editing' : null,
              isVirtualPill ? 'is-virtual-pill' : null,
              taskState !== null ? 'has-task' : null,
              taskState === 'done' ? 'is-task-done' : null,
              isCodeKind ? 'is-code-block' : null,
              isQuoteKind ? 'is-quote-block' : null,
            ].filter(Boolean).join(' '),
          }
        : {})}
      onRowContextMenu={handleRowContextMenu}
      onRowClick={handleRowClick}
      layoutId={decoration.motion ? `row:${rowKey}` : undefined}
      bullet={
        <BlockBulletSmart
          blockId={item.block.id}
          title={bulletTimesTitle}
          ancestorIds={ancestorIds}
          hasHiddenContent={bulletHasHiddenContent}
          hasContent={bulletHasHiddenContent && hasContent}
          glyph={bulletGlyph}
          onHoist={hoistFromBullet}
          onOpenElsewhere={openElsewhere}
          tinted={tags.length > 0 || isLiveTag || decoration.bulletTint !== undefined}
          templated={!!item.block.templateTag}
          tint={bulletTint}
          tints={bulletTints}
          collapseKey={effectiveCollapseKey}
          passive={isInNonCollapsibleHost}
        />
      }
      content={
        <>
        {taskState !== null && <TaskCheckbox state={taskState} onToggle={taskActions.click} />}
        <BlockTitleText
          morphKey={decoration.motion ? `row:${rowKey}` : null}
          className={inlineTags ? 'block-title-cell has-inline-tags' : 'block-title-cell'}
          taskCount={taskCountLabel}
          onMouseDown={inlineTags ? onTextCellMouseDown : undefined}
          tint={isPill ? ownTint : isVirtualPill ? soleLinkTint : undefined}
        >
          {decoration.contentCell !== null ? (
            // A typed cell — a date picker, a number field. The hidden
            // editable beside it is load-bearing, not vestigial:
            // `useBlockEditor` owns this block's content, its autosave and
            // its blur write-back, and `divRef` is how it reaches the DOM.
            // A typed editor writes through the same service; it does not
            // get a second data path.
            <>
              {decoration.contentCell}
              {/* A sidebar row's carries no id: the window finds a block's
                  editor by it (an undo's text and caret), and the sidebar,
                  always on screen and first, would answer for the page. */}
              <div ref={divRef} data-block-id={decoration.sidebar === true ? undefined : item.block.id} style={{ display: 'none' }} />
            </>
          ) : isPill && !isEditingPill ? (
            asClonePill ? (
              // Read-only-at-rest clone pill: single-key typing
              // (reify-on-type) and Enter-sibling/indent are
              // suppressed so the rendering can't be mutated by
              // accident. Double-click still drops into canonical
              // edit mode — same gesture as every other clone in
              // the app — so the property def's name remains
              // editable from its property-table renderings. Detach
              // removes the rendering via the host's override.
              <PillWidget
                content={liveBlockContent}
                blockId={item.block.id}
                onEditCanonical={handlePillDoubleClick}
                onDetach={onDetachOverride ?? onDeleteRow}
                onNextCell={rowGestures?.onNextCell}
                onLinkMouseDown={handleLinkHoist}
                onOpenElsewhere={openPillElsewhere}
                tint={ownTint}
                onChipClick={clickCloneChip}
                onChipRename={renameChip}
                chipOpen={cloneChipOpen}
                row
              />
            ) : (
              // Keyed so React never recycles the editor div into this one.
              <div key="pill-slot" ref={pillSlotRef} className={tagInputOpen && tagInputInline ? 'pill-with-tag-query' : 'pill-row-slot'}>
                <PillWidget
                  content={liveBlockContent}
                  blockId={item.block.id}
                  onAddText={(char: string, side: 'left' | 'right') => {
                    // A space typed first is the one the first letter brings
                    // with it anyway (\`reifiedPillContent\`): taken as the
                    // row's first character it went in with that one, and
                    // both were lost (TASKS.md, Outliner, 2026-10-18).
                    if (char.trim() === '') return
                    if (char === '#') openTagInputOnPillTarget()
                    else void onReifyOnTypeRow(char, side)
                  }}
                  onEditCanonical={handlePillDoubleClick}
                  onDetach={onDeleteRow}
                  onEnterSibling={(side) =>
                    side === 'left' ? onEnterRow('', liveBlockContent) : onEnterRow(liveBlockContent, '')
                  }
                  onIndent={(outdent) => (outdent ? handleShiftTab() : handleTab())}
                  onPrevCell={rowGestures?.onPrevCell}
                  onMove={(direction) => (direction === 'up' ? onMoveUpRow() : onMoveDownRow())}
                  onAltEnter={openNote}
                  onShiftEnter={onPillShiftEnter}
                  onToggleTask={taskActions.cmdEnter}
                  onLinkMouseDown={handleLinkHoist}
                  onOpenElsewhere={openPillElsewhere}
                  tint={ownTint}
                  onChipClick={clickCloneChip}
                  onChipRename={renameChip}
                  chipOpen={cloneChipOpen}
                  after={quoteTools ?? undefined}
                  row
                  onPress={rowGestures?.onPillPress}
                  onKeyDownFirst={rowGestures?.onPillKeyDown}
                />
                {tagInputOpen && tagInputInline && tagInputField}
              </div>
            )
          ) : (
            <div
              ref={divRef}
              data-block-id={item.block.id}
              className="block-editor-input"
              data-placeholder={untitledLabel(item.block.kind)}
              data-code={isCodeKind ? '' : undefined}
              contentEditable={!readOnly}
              suppressContentEditableWarning
              spellCheck={spellcheck && !isCodeKind}
              autoCorrect="off"
              autoCapitalize="off"
              onKeyDown={e => {
                if (runAddTagKeys(e)) return
                if (!pillModeActive && handleChipKeyDown(e)) return
                ;(pillModeActive ? handlePillKeyDown : handleKeyDownWithMention)(e)
              }}
              onBeforeInput={handleBeforeInput}
              onInput={handleInputWithCloneWarning}
              onFocus={() => { setEditingFrom(liveBlockContent); handleFocusWithCloneWarning() }}
              onBlur={() => { addPreviewsOnLeave(editingFrom); setEditingFrom(null); clearChipSelection(); void handleBlur() }}
              onMouseDown={handleDivMouseDown}
              onDoubleClick={e => {
                const chip = e.target instanceof Element ? e.target.closest<HTMLElement>('.file-chip[data-file-path]') : null
                if (chip) {
                  renameChip(chip)
                  return
                }
                // A web link's double press opened Edit link on its mousedown.
                if (e.target instanceof Element && e.target.closest('.web-link, .auto-link') !== null) return
                handlePillDoubleClick()
              }}
              onCopy={(e) => { if (!handleChipClipboard(e)) handleCopy(e) }}
              onCut={(e) => { if (!handleChipClipboard(e)) handleCut(e) }}
              onPaste={e => {
                // A link pasted amid the text opens its card (above).
                pastedAt.current = Date.now()
                // Files land as attachments on every surface; a gesture's
                // own paste (a value cell's single line) takes the rest.
                if (handleFilePaste(e)) return
                ;(rowGestures?.onPaste ?? handlePaste)(e)
              }}
              // Seed the editable's DOM during render so text + pills paint
              // in the first frame. useBlockEditor's mount effect skips its
              // own write when the DOM is already populated.
              dangerouslySetInnerHTML={initialEditorHtml}
            />
          )}
          {inlineTags && inlineTagChips}
          {isCodeKind && decoration.contentCell === null && (
            <CodeBlockTools
              blockId={item.block.id}
              header={codeHeader}
              language={codeLanguage}
              editorRef={divRef}
              pickerOpen={languagePickerOpen}
              onPickerOpenChange={setLanguagePickerOpen}
            />
          )}
        </BlockTitleText>
        </>
      }
      note={underRowSlot}
      above={pathSlot}
      rowExtras={
        <>
          {decoration.editors && decoration.trailingChips.length > 0 && (
            <div className="block-decoration-chips">
              {decoration.trailingChips}
            </div>
          )}
          {showCloneEditWarning && livePlaceCount > 1 && (
            <div
              className="clone-edit-warning"
              style={{ '--clone-warning-hold': `${CLONE_WARNING_HOLD_MS}ms` } as CSSProperties}
              aria-hidden
            >
              Editing in {livePlaceCount.toLocaleString('en')} places
            </div>
          )}
          {/* The sidebar shows a row's name alone, its bullet in its
              tags' colour (your answer, 2026-11-16). */}
          {shownTags.length > 0 && !inlineTags && decoration.sidebar !== true && (
            <div className="block-tags">
              {shownTags.map((tag) => (
                <TagChip
                  key={tag}
                  tag={tag}
                  onOpen={() => navigateToTag(tag)}
                  onRemove={() => { void removeShownTag(tag) }}
                />
              ))}
              {detailsSlot}
            </div>
          )}
          {tagInputOpen && !tagInputInline && tagInputField}
          {tagQuery !== null && (
            <TagAutocomplete
              results={tagResults}
              selectedIndex={selectedTagIndex}
              query={tagQuery}
              onSelect={applyTagAndAdd}
              onCreate={createTagFromQuery}
              anchorOffset={tagAnchor}
            />
          )}
          {slashQuery !== null && slashResults.length > 0 && (
            <ActionAutocomplete
              results={slashResults}
              selectedIndex={selectedSlashIndex}
              onPick={pickSlash}
              anchorOffset={slashAnchor}
            />
          )}
          {mentionQuery !== null && (
            <MentionAutocomplete
              results={mentionResults}
              selectedIndex={selectedMentionIndex}
              query={mentionQuery}
              onPick={(row) => { void pickMention(row) }}
              onCreateBlock={createAndMentionBlock}
              onIgnore={ignoreMention}
              anchorOffset={mentionAnchor}
            />
          )}
          {selectionMention !== null && (
            <SelectionMentionAutocomplete
              label={selectionMention.label}
              address={selectionAddress}
              linkedHref={selectionMention.href ?? null}
              onLinkAddress={linkSelectionToAddress}
              onRemoveLink={unlinkSelectionMention}
              searchQuery={selectionSearchQuery}
              setSearchQuery={setSelectionSearchQuery}
              results={selectionMentionResults}
              selectedIndex={selectedSelectionMentionIndex}
              setSelectedIndex={setSelectedSelectionMentionIndex}
              onSelect={onSelectSelectionMention}
              onCreate={createAndSelectionMention}
              onClose={closeSelectionMention}
            />
          )}
          {decoration.referenceCount && badgeCount > 1 && item.placement && (
            <BlockReferenceBadge
              placementId={item.placement.id}
              referenceCount={badgeCount}
            />
          )}
          {(shownTags.length === 0 || inlineTags) && detailsSlot}
          {nameTaken !== null && (
            // The name is kept in the editor, unsaved, so the user can
            // change it; this says why it did not stick.
            <span className="chip chip--warning" role="status">
              {nameTaken === 'tag' ? 'Another tag has this name' : 'Another property has this name'}
            </span>
          )}
          {parentKind === FIELDS_KIND && tagContext && role.role === 'property-definition' && (
            // A binding inside a tag's `Fields` container carries the one
            // thing the definition itself cannot: whether this tag requires
            // it. A word, in the row, never a glyph on the right.
            <BindingRequiredWord tag={tagContext} propertyId={item.block.id} />
          )}
          {typeof rowExtrasAppend === 'function' ? rowExtrasAppend(rowContextRef.current) : rowExtrasAppend}
          {fieldPickerEnabled && fieldPicker.isOpen(rowContextRef.current) && (
            <FieldCandidateAutocomplete
              entries={fieldPicker.entries}
              query={fieldPicker.query}
              selected={(() => {
                const entry = fieldPicker.selectable[fieldPicker.selectedIndex]
                return entry === undefined ? null : entryKey(entry)
              })()}
              tag={tagContext ?? ''}
              onPick={fieldPicker.pick}
            />
          )}
        </>
      }
      // Portal view (or any caller appending an extra slot) forces the row
      // to render its `below` slot even when there's nothing else under it
      // (no children, no properties). Without this, a portal opened on a
      // leaf row would be invisible — the shell hides `below` while
      // collapsed, and leaf rows default to collapsed.
      collapsed={(portalLinkId !== null || referencesOpen || belowSlotAppend != null) ? false : collapsed}
      // Async-resizing inner content: portal panels load their target
      // async, the references panel's useBlockReferences fetches async.
      // Skipping the height entrance animation prevents the
      // animation-locks-at-loading-height stagger we hit before.
      asyncBelow={portalLinkId !== null || referencesOpen}
      below={(portalLinkId !== null || referencesOpen || hasProperties || hasChildren || hasInheritedFields || searchPanel || hasSettingsRows || tagSlotAddRow !== null || belowSlotAppend != null) ? (
        <>
          {hasSettingsRows && !collapsed && (
            isPropertyDefinition
              ? <PropertySettingsRows propertyId={item.block.id} valuesRows={valuesRows} />
              : <TagSettingsRows tagId={item.block.id} />
          )}
          {portalLinkId !== null && (
            <PortalView
              hostPlacementId={rowKey}
              linkId={portalLinkId}
              hostAncestorIds={[...ancestorIds, item.block.id]}
              onHoist={onHoist}
              onClose={() => closePortal(rowKey)}
            />
          )}
          {hasProperties && !collapsed && (
            <BlockPropertiesSection
              blockId={item.block.id}
              placementId={item.placement?.id}
              onHoist={onHoist}
              ancestorIds={[...ancestorIds, item.block.id]}
            />
          )}
          {!collapsed && !isSearchKind && decoration.belowSlots.includes('references') && (
            // What points at the row's node, by name, under its Properties.
            <InverseRelationsSection
              blockId={item.block.id}
              onHoist={onHoist}
              onNavigateAbsolute={(targetId, fullPath) => navigateToBlock(targetId, fullPath, seenPathFrom(fullPath), 'reference')}
            />
          )}
          {referencesOpen && (
            <ReferencesSection
              blockId={item.block.id}
              currentParentId={parentBlockId || null}
              onHoist={onHoist}
              onNavigateAbsolute={(targetId, fullPath) => navigateToBlock(targetId, fullPath, seenPathFrom(fullPath), 'reference')}
            />
          )}
          {hasInheritedFields && !collapsed && (
            // The fields the tag inherits (T7), before its own.
            <InheritedFieldRows fields={inheritedFields} ancestorIds={[...ancestorIds, item.block.id]} onHoist={onHoist} />
          )}
          {searchPanel && (
            // What the results are, then how they show (the view's line),
            // then the results: under the node's own Properties.
            <SearchSetupPanel
              blockId={item.block.id}
              placementId={item.placement?.id}
            />
          )}
          {viewSlot}
          <RowList rank={[RANK.children]} keys={childKeys} fill={fillChildren} />
          {hasChildren && !collapsed && entries.map((entry) => {
            // A list with a view shows in its order, a group's head before
            // its first row (V1, docs/plans/views.md).
            if (entry.kind === 'group') {
              return (
                <GroupHead
                  key={`group:${entry.group.key}`}
                  group={entry.group}
                  parentBlockId={item.block.id}
                  ancestorIds={[...ancestorIds, item.block.id]}
                  onHoist={onHoist}
                />
              )
            }
            const shown = listedChildren === children
              ? drawChild(entry.item, entry.index, entry.prev)
              : drawChild(entry.item, children.indexOf(entry.item), entry.prev !== undefined ? entry.prev : (listedChildren[entry.index - 1] ?? null), listedChildren)
            return firstRun !== null && entry.index === firstRun - 1 ? (
              <Fragment key={entry.item.block.id}>
                {shown}
                {showMore}
              </Fragment>
            ) : shown
          })}
          {hasChildren && !collapsed && firstRun === null && showMore}
          {tagSlotAddRow}
          {belowSlotAppend}
        </>
      ) : null}
    />
    {tagDeleteDialog}
    {lightbox !== null && (
      <AttachmentLightbox
        path={lightbox.path}
        label={lightbox.label}
        hostId={lightbox.hostId}
        place={lightbox.place}
        passage={lightbox.passage}
        // A clipping under this row shows at once, as a child made by
        // Shift+Enter does; under an ancestor, that row is open already.
        onClipped={lightbox.hostId === item.block.id ? () => ensureExpanded(effectiveCollapseKey) : undefined}
        onClose={() => setLightbox(null)}
      />
    )}
    {linkPill && !readOnly && (
      <LinkToolbar
        pill={linkPill}
        preview={previewSwitchOf(linkPill.dataset['href'] ?? '')}
        shownPage={portalLinkId}
        onTogglePage={(pageId) => togglePortal(rowKey, pageId)}
        onKeep={(url) => keepLink(url, linkPill)}
        onPreview={() => switchPreviewOf(linkPill.dataset['href'] ?? '')}
        onEdit={() => setWebLabelAnchor(linkPill)}
        onDone={clearChipSelection}
      />
    )}
    {webLabelAnchor && (
      <LinkLabelEditor
        pill={webLabelAnchor}
        placeholder="Link text…"
        href={webLabelAnchor.dataset['href'] ?? normalizeAutoLinkUrl(webLabelAnchor.textContent ?? '')}
        onSave={(label, opts) => void editLinkLabel(webLabelAnchor, label, opts)}
        onClose={() => setWebLabelAnchor(null)}
      />
    )}
    <BlockMenu
      {...menuBase}
      movablePlacement={movablePlacement}
      onAddTag={() => {
        setTagInputInline(false)
        setTagInputOpen(true)
        setTagInputTargetIds(menuMultiTagIds)
      }}
      addTagMultiCount={menuMultiTagIds?.length}
      batch={menuBatch ? {
        blockIds: menuBatch,
        moveTo: (destinationId) => selectionActionsRef.current?.moveSelectedTo(destinationId) ?? Promise.resolve(),
        delete: () => { void selectionActionsRef.current?.deleteSelected() },
        duplicate: () => { void selectionActionsRef.current?.duplicateSelected() },
      } : null}
      // Duplicate where Cmd+D works: a row of the tree, not schema, not a calendar label.
      onDuplicate={
        atLibraryTop || listingOnly || !decoration.structural || isTagBlock || isPropertyDefinition || isCalendarBlock
          ? undefined
          : () => {
              const end = (divRef.current?.textContent ?? '').length
              void handleDuplicate(end)
            }
      }
      pill={menuPill}
    />
    </ListFilterContext.Provider>
  )
}

// --- the row, memoized ----------------------------------------------------------
//
// A list fetched again after an edit hands every row new props, and a row
// rendered again costs about 40 µs: 209 ms for a 5,000-row page at every
// save of the row being typed in (VZ1, stage 1, docs/plans/virtualization.md).
// A row whose props are as they were renders nothing again. `item` and
// `viewPrev` are told apart by identity (`useChildren` keeps an unchanged
// row's object, `lib/keep-rows.ts`); `siblings` by what the row reads of
// them, each one's block, placement and position, so the row above being
// typed in changes nothing here; `ancestorIds` by its ids; the decoration
// overrides by their values, since a surface writes them anew each render.

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  return a === b || (a.length === b.length && a.every((s, i) => s === b[i]))
}

function sameShallow(a: object | undefined, b: object | undefined): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k])
}

function sameRowProps(prev: OutlineItemProps, next: OutlineItemProps): boolean {
  const keys = Object.keys(next) as (keyof OutlineItemProps)[]
  if (keys.length !== Object.keys(prev).length) return false
  for (const key of keys) {
    switch (key) {
      case 'siblings':
        if (!samePlaces(prev.siblings, next.siblings)) return false
        break
      case 'ancestorIds':
        if (!sameStrings(prev.ancestorIds, next.ancestorIds)) return false
        break
      case 'decorationOverrides':
        if (!sameShallow(prev.decorationOverrides, next.decorationOverrides)) return false
        break
      default:
        if (prev[key] !== next[key]) return false
    }
  }
  return true
}

export const OutlineItem = memo(OutlineItemRow, sameRowProps)
